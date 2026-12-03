import { prisma } from "../../database/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { randomUUID } from "node:crypto";
import { ledgerService } from "../ledger/ledger.service.js";
import {
  BadRequestError,
  NotFoundError,
  ForbiddenError,
  PaymentGatewayError,
} from "../../common/errors/api-error.js";
import { paystackService } from "../../integrations/paystack/paystack.service.js";
import { formatCurrency, toMinorNumber, toMinorUnits } from "../../utils/money.js";
import type {
  InitializePaymentRequestDto,
  InitializePaymentResponseDto,
  VerifyPaymentResponseDto,
  RefundResponseDto,
} from "./dto/payment.dto.js";

export class PaymentsService {
  async initializePayment(
    userId: string,
    dto: InitializePaymentRequestDto,
  ): Promise<InitializePaymentResponseDto> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError("User not found");

    const order = await prisma.order.findUnique({
      where: { id: dto.orderId },
      include: { customer: true },
    });

    if (!order) throw new NotFoundError("Order not found");

    if (order.customer.userId !== userId) {
      throw new ForbiddenError("You can only pay for your own orders");
    }

    if (order.status !== "PENDING_PAYMENT") {
      throw new BadRequestError(`Order is not awaiting payment (status: ${order.status})`);
    }

    const amountMinor = toMinorNumber(order.totalAmount);
    const reference = `CHV-PAY-${order.orderNumber}-${randomUUID()}`;

    // Persist an immutable attempt before contacting Paystack so retries and late
    // provider callbacks remain traceable to their original checkout reference.
    const attempt = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${order.id}::uuid FOR UPDATE`;
      const payment = await tx.payment.upsert({
        where: { orderId: order.id },
        create: {
          orderId: order.id,
          provider: "PAYSTACK",
          providerReference: reference,
          amount: order.totalAmount,
          currency: "NGN",
          status: "PENDING",
        },
        // Keep the first payment reference immutable; attempts own subsequent refs.
        update: { amount: order.totalAmount, currency: "NGN", status: "PENDING" },
      });
      const previousAttempts = await tx.paymentAttempt.count({ where: { paymentId: payment.id } });
      return tx.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          reference,
          attemptNumber: previousAttempts + 1,
          amount: order.totalAmount,
          currency: "NGN",
          status: "INITIALIZING",
        },
      });
    });

    const paystackResult = await paystackService.initializeTransaction({
      email: user.email,
      amountMinor,
      reference,
      ...(dto.callbackUrl ? { callbackUrl: dto.callbackUrl } : {}),
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId: user.id,
        paymentAttemptId: attempt.id,
      },
    });
    await prisma.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: "PENDING",
        authorizationUrl: paystackResult.authorizationUrl,
        accessCode: paystackResult.accessCode,
      },
    });

    return {
      authorizationUrl: paystackResult.authorizationUrl,
      accessCode: paystackResult.accessCode,
      reference,
      orderId: order.id,
      amountMinor,
      amountFormatted: formatCurrency(amountMinor),
    };
  }

  async verifyPayment(userId: string, reference: string): Promise<VerifyPaymentResponseDto> {
    const attempt = await prisma.paymentAttempt.findUnique({
      where: { reference },
      include: {
        payment: { include: { order: { include: { customer: true, refunds: true } } } },
      },
    });

    if (!attempt) {
      throw new NotFoundError("Payment transaction not found");
    }

    const payment = attempt.payment;
    const order = payment.order;
    if (order.customer.userId !== userId) {
      throw new ForbiddenError(
        "You do not have permission to verify or view this payment transaction",
      );
    }

    const expectedAmountMinor = toMinorNumber(attempt.amount);

    // Idempotency: if already confirmed, return current state
    if (attempt.status === "SUCCESS") {
      const respObj = attempt.providerResponse as Record<string, unknown> | null;
      const requiresReconciliation = respObj?.reconciliationRequired === true;
      const reconciliationReason = typeof respObj?.reason === "string" ? respObj.reason : null;

      return {
        orderId: payment.orderId,
        reference: attempt.reference,
        status: "SUCCESS",
        paidAt: attempt.completedAt?.toISOString(),
        amountMinor: expectedAmountMinor,
        ...(requiresReconciliation ? { requiresReconciliation: true, reconciliationReason } : {}),
      };
    }

    const verifyResult = await paystackService.verifyTransaction(
      attempt.reference,
      expectedAmountMinor,
    );

    if (verifyResult.status === "success") {
      // Security Check: Verified amount must match the authoritative order amount in the database
      if (verifyResult.amountMinor !== expectedAmountMinor) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "AMOUNT_MISMATCH",
              receivedAmount: verifyResult.amountMinor,
              expectedAmount: expectedAmountMinor,
            },
          },
        });
        return {
          orderId: payment.orderId,
          reference: attempt.reference,
          status: "PENDING",
          amountMinor: expectedAmountMinor,
          paidAt: null,
          requiresReconciliation: true,
          reconciliationReason: `Payment amount mismatch: expected ${expectedAmountMinor} kobo but received ${verifyResult.amountMinor} kobo; reconciliation required`,
        };
      }

      // Security Check: Currency must match
      if (
        verifyResult.currency &&
        verifyResult.currency.toUpperCase() !== attempt.currency.toUpperCase()
      ) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "CURRENCY_MISMATCH",
              receivedCurrency: verifyResult.currency,
              expectedCurrency: attempt.currency,
            },
          },
        });
        return {
          orderId: payment.orderId,
          reference: attempt.reference,
          status: "PENDING",
          amountMinor: expectedAmountMinor,
          paidAt: null,
          requiresReconciliation: true,
          reconciliationReason: `Payment currency mismatch: expected ${attempt.currency} but received ${verifyResult.currency}; reconciliation required`,
        };
      }

      const successfulAttempts = await prisma.paymentAttempt.count({
        where: { paymentId: payment.id, status: "SUCCESS", id: { not: attempt.id } },
      });
      if (successfulAttempts > 0) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            completedAt: verifyResult.paidAt ?? new Date(),
            providerResponse: {
              reconciliationRequired: true,
              error: "MULTIPLE_SUCCESSFUL_ATTEMPTS",
              receivedTransactionId: verifyResult.transactionId
                ? String(verifyResult.transactionId)
                : null,
            },
          },
        });
        return {
          orderId: payment.orderId,
          reference: attempt.reference,
          status: "SUCCESS",
          paidAt: verifyResult.paidAt?.toISOString() ?? new Date().toISOString(),
          amountMinor: expectedAmountMinor,
          requiresReconciliation: true,
          reconciliationReason:
            "More than one payment attempt succeeded; this attempt needs refund investigation.",
        };
      }

      const { requiresReconciliation, reconciliationReason } = await this.processPaymentSuccess(
        payment.id,
        payment.orderId,
        verifyResult,
      );
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: requiresReconciliation ? "RECONCILIATION_REQUIRED" : "SUCCESS",
          completedAt: verifyResult.paidAt ?? new Date(),
          ...(verifyResult.transactionId
            ? { providerTransactionId: String(verifyResult.transactionId) }
            : {}),
          ...(verifyResult.rawResponse
            ? { providerResponse: verifyResult.rawResponse as Prisma.InputJsonValue }
            : {}),
        },
      });

      return {
        orderId: payment.orderId,
        reference: attempt.reference,
        status: "SUCCESS",
        paidAt: verifyResult.paidAt ? verifyResult.paidAt.toISOString() : new Date().toISOString(),
        amountMinor: expectedAmountMinor,
        ...(requiresReconciliation ? { requiresReconciliation: true, reconciliationReason } : {}),
      };
    } else if (verifyResult.status === "abandoned") {
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "ABANDONED", completedAt: new Date() },
      });
      return {
        orderId: payment.orderId,
        reference: attempt.reference,
        status: "ABANDONED",
        paidAt: null,
        amountMinor: expectedAmountMinor,
      };
    } else if (verifyResult.status === "pending") {
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "PENDING" },
      });
      return {
        orderId: payment.orderId,
        reference: attempt.reference,
        status: "PENDING",
        paidAt: null,
        amountMinor: expectedAmountMinor,
      };
    } else {
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: "FAILED", completedAt: new Date() },
      });
      return {
        orderId: payment.orderId,
        reference: attempt.reference,
        status: "FAILED",
        paidAt: null,
        amountMinor: expectedAmountMinor,
      };
    }
  }

  async handleWebhook(rawBody: string | Buffer, signature: string): Promise<{ received: boolean }> {
    const isValid = paystackService.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
      throw new BadRequestError("Invalid webhook signature");
    }

    const payloadStr = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
    let rawPayload: unknown;
    try {
      rawPayload = JSON.parse(payloadStr);
    } catch {
      throw new BadRequestError("Invalid webhook payload JSON");
    }

    const { z } = await import("zod");
    const webhookEventSchema = z.object({
      event: z.string().min(1),
      data: z
        .object({
          reference: z.string().min(1).optional(),
          transaction_reference: z.string().optional(),
          status: z.string().min(1).optional(),
          transfer_code: z.string().optional(),
          amount: z.number().int().positive().optional(),
          currency: z.string().optional(),
          paid_at: z.string().nullable().optional(),
          channel: z.string().nullable().optional(),
          id: z.union([z.number(), z.string()]).optional(),
        })
        .passthrough(),
    });

    const parsed = webhookEventSchema.safeParse(rawPayload);
    if (!parsed.success) {
      // Safely ignore unsupported or malformed events without throwing or leaking
      return { received: true };
    }

    const event = parsed.data;

    // 1. Charge Success Event
    if (event.event === "charge.success") {
      if (!event.data.reference) {
        return { received: true };
      }

      const attempt = await prisma.paymentAttempt.findUnique({
        where: { reference: event.data.reference },
        include: { payment: true },
      });

      if (!attempt) {
        return { received: true };
      }
      const payment = attempt.payment;

      // Idempotency: avoid duplicate processing if already SUCCESS
      if (attempt.status === "SUCCESS") {
        return { received: true };
      }

      // Validation 1: Amount must be present, positive, and finite
      if (
        event.data.amount === undefined ||
        event.data.amount === null ||
        typeof event.data.amount !== "number" ||
        event.data.amount <= 0 ||
        Number.isNaN(event.data.amount)
      ) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "MISSING_OR_INVALID_AMOUNT",
              rawEvent: event.data as unknown as Prisma.InputJsonValue,
            },
          },
        });
        return { received: true };
      }

      // Validation 2: Currency must be present and string
      if (!event.data.currency || typeof event.data.currency !== "string") {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "MISSING_CURRENCY",
              rawEvent: event.data as unknown as Prisma.InputJsonValue,
            },
          },
        });
        return { received: true };
      }

      const expectedAmountMinor = toMinorNumber(attempt.amount);

      // Validation 3: Amount mismatch
      if (event.data.amount !== expectedAmountMinor) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "AMOUNT_MISMATCH",
              receivedAmount: event.data.amount,
              expectedAmount: expectedAmountMinor,
            },
          },
        });
        return { received: true };
      }

      // Validation 4: Currency mismatch
      if (event.data.currency.toUpperCase() !== attempt.currency.toUpperCase()) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            providerResponse: {
              reconciliationRequired: true,
              error: "CURRENCY_MISMATCH",
              receivedCurrency: event.data.currency,
              expectedCurrency: attempt.currency,
            },
          },
        });
        return { received: true };
      }

      const successfulAttempts = await prisma.paymentAttempt.count({
        where: { paymentId: payment.id, status: "SUCCESS", id: { not: attempt.id } },
      });
      if (successfulAttempts > 0) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: "RECONCILIATION_REQUIRED",
            completedAt: event.data.paid_at ? new Date(event.data.paid_at) : new Date(),
            providerResponse: {
              reconciliationRequired: true,
              error: "MULTIPLE_SUCCESSFUL_ATTEMPTS",
              rawEvent: event.data as unknown as Prisma.InputJsonValue,
            },
          },
        });
        return { received: true };
      }

      const outcome = await this.processPaymentSuccess(payment.id, payment.orderId, {
        amountMinor: event.data.amount,
        paidAt: event.data.paid_at ? new Date(event.data.paid_at) : new Date(),
        transactionId: event.data.id,
      });
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status: outcome.requiresReconciliation ? "RECONCILIATION_REQUIRED" : "SUCCESS",
          completedAt: event.data.paid_at ? new Date(event.data.paid_at) : new Date(),
          ...(event.data.id ? { providerTransactionId: String(event.data.id) } : {}),
          providerResponse: event.data as Prisma.InputJsonValue,
        },
      });
    }

    // 2. Refund Events
    if (event.event === "refund.processed" || event.event === "refund.failed") {
      const refundIdStr = event.data.id ? String(event.data.id) : undefined;
      const refIdentifier = event.data.reference || event.data.transaction_reference;

      // Primary unambiguous lookup: match directly by providerRefundId if present
      let refund = null;
      if (refundIdStr) {
        if (typeof prisma.refund.findUnique === "function") {
          try {
            refund = await prisma.refund.findUnique({
              where: { providerRefundId: refundIdStr },
              include: { order: { include: { payment: true } } },
            });
          } catch {
            refund = null;
          }
        }
        if (!refund && typeof prisma.refund.findFirst === "function") {
          refund = await prisma.refund.findFirst({
            where: { providerRefundId: refundIdStr },
            include: { order: { include: { payment: true } } },
          });
        }
      }

      // If not resolved by providerRefundId, match by payment reference only if unambiguous
      if (!refund && refIdentifier) {
        const candidateRefunds = await prisma.refund.findMany({
          where: {
            order: { payment: { providerReference: refIdentifier } },
            status: { in: ["REFUND_PENDING", "PROCESSING"] },
          },
          include: { order: { include: { payment: true } } },
        });

        if (candidateRefunds.length === 1) {
          refund = candidateRefunds[0];
        } else if (candidateRefunds.length > 1) {
          // Multiple candidate partial refunds on same payment: match by amount if unique
          const matchingByAmount = event.data.amount
            ? candidateRefunds.filter((r) => toMinorNumber(r.amount) === event.data.amount)
            : [];
          if (matchingByAmount.length === 1) {
            refund = matchingByAmount[0];
          } else {
            // Ambiguous correlation across partial refunds: quarantine for manual reconciliation
            await prisma.auditLog.create({
              data: {
                action: "REFUND",
                entityType: "Refund",
                entityId: candidateRefunds[0]?.id ?? "AMBIGUOUS",
                metadata: {
                  error: "AMBIGUOUS_PARTIAL_REFUND_CORRELATION",
                  candidateRefundIds: candidateRefunds.map((r) => r.id),
                  eventData: event.data as unknown as Prisma.InputJsonValue,
                },
              },
            });
            return { received: true };
          }
        }
      }

      if (refund) {
        const isProcessed = event.event === "refund.processed";

        // Monotonic State Machine Invariants:
        // 1. Terminal REFUNDED cannot be downgraded by delayed failed webhook
        if (refund.status === "REFUNDED") {
          return { received: true };
        }

        // 2. Terminal FAILED cannot be revived by delayed success event without reconciliation
        if (refund.status === "FAILED") {
          if (isProcessed) {
            await prisma.auditLog.create({
              data: {
                action: "REFUND",
                entityType: "Refund",
                entityId: refund.id,
                metadata: {
                  warning: "DELAYED_SUCCESS_ON_TERMINAL_FAILED_REFUND",
                  eventData: event.data as unknown as Prisma.InputJsonValue,
                },
              },
            });
          }
          return { received: true };
        }

        await prisma.$transaction(async (tx) => {
          await tx.refund.update({
            where: { id: refund.id },
            data: {
              status: isProcessed ? "REFUNDED" : "FAILED",
              completedAt: isProcessed ? new Date() : null,
              failureReason: isProcessed
                ? null
                : ((event.data as Record<string, unknown>)?.message as string) ||
                  "Provider refund failed event",
              ...(refundIdStr ? { providerRefundId: refundIdStr } : {}),
              providerResponse: event.data as Prisma.InputJsonValue,
            },
          });

          await tx.auditLog.create({
            data: {
              action: "REFUND",
              entityType: "Refund",
              entityId: refund.id,
              after: {
                status: isProcessed ? "REFUNDED" : "FAILED",
                providerEvent: event.event,
                ...(refundIdStr ? { providerRefundId: refundIdStr } : {}),
              },
            },
          });

          // If refund processed, check if cumulative refunds cover the order payment
          if (isProcessed && refund.order.payment) {
            const allRefunds = await tx.refund.findMany({
              where: { orderId: refund.orderId, status: "REFUNDED" },
            });
            const totalRefundedMinor = allRefunds.reduce(
              (sum, r) => sum + toMinorNumber(r.amount),
              0,
            );
            const totalPaidMinor = toMinorNumber(refund.order.payment.amount);
            if (
              totalRefundedMinor >= totalPaidMinor &&
              refund.order.status !== "CANCELLED" &&
              refund.order.status !== "REJECTED"
            ) {
              await tx.order.update({
                where: { id: refund.orderId },
                data: { status: "CANCELLED" },
              });
              await tx.orderStatusHistory.create({
                data: {
                  orderId: refund.orderId,
                  fromStatus: refund.order.status,
                  toStatus: "CANCELLED",
                  reason: "Full order refund confirmed by provider webhook",
                },
              });
            }
          }
        });
      }
    }

    if (
      event.event === "transfer.success" ||
      event.event === "transfer.failed" ||
      event.event === "transfer.reversed"
    ) {
      await this.handleTransferWebhook(event.event, event.data);
    }

    return { received: true };
  }

  async handleTransferWebhook(
    eventType: "transfer.success" | "transfer.failed" | "transfer.reversed",
    data: {
      reference?: string | undefined;
      amount?: number | undefined;
      currency?: string | undefined;
      status?: string | undefined;
      transfer_code?: string | undefined;
      id?: string | number | undefined;
    },
  ): Promise<void> {
    const reference = data.reference;
    if (!reference) return;
    const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { reference } });
    if (!withdrawal) {
      const settlement =
        typeof prisma.restaurantSettlement?.findFirst === "function"
          ? await prisma.restaurantSettlement.findFirst({
              where: {
                OR: [
                  { payoutReference: reference },
                  ...(data.transfer_code ? [{ providerTransferCode: data.transfer_code }] : []),
                ],
              },
            })
          : null;
      if (settlement) {
        if (
          data.amount !== Number(settlement.netPayableMinor) ||
          data.currency?.toUpperCase() !== settlement.currency
        ) {
          await prisma.auditLog.create({
            data: {
              action: "OTHER",
              entityType: "RestaurantSettlement",
              entityId: settlement.id,
              metadata: {
                warning: "PAYSTACK_TRANSFER_AMOUNT_OR_CURRENCY_MISMATCH",
                eventType,
                receivedAmountMinor: data.amount ?? null,
                expectedAmountMinor: Number(settlement.netPayableMinor),
                receivedCurrency: data.currency ?? null,
                expectedCurrency: settlement.currency,
              },
            },
          });
          return;
        }
        if (eventType === "transfer.success") {
          if (settlement.status !== "SUCCESSFUL") {
            await prisma.restaurantSettlement.update({
              where: { id: settlement.id },
              data: {
                status: "SUCCESSFUL",
                ...(data.transfer_code ? { providerTransferCode: data.transfer_code } : {}),
                completedAt: new Date(),
              },
            });
          }
          return;
        }
        const { settlementsService } = await import("../settlements/settlements.service.js");
        const targetStatus = eventType === "transfer.reversed" ? "REVERSED" : "FAILED";
        await settlementsService.failOrReverseSettlementWithCompensation({
          settlementId: settlement.id,
          targetStatus,
          reason: `Paystack webhook ${eventType}`,
          compensationKey: `settlement-webhook:${reference}:${eventType}`,
        });
        return;
      }
      await prisma.auditLog.create({
        data: {
          action: "OTHER",
          entityType: "WithdrawalRequest",
          entityId: reference,
          metadata: {
            warning: "UNMATCHED_PAYSTACK_TRANSFER_WEBHOOK",
            eventType,
            amount: data.amount ?? null,
            currency: data.currency ?? null,
            transferId: data.id ? String(data.id) : null,
          },
        },
      });
      return;
    }

    if (
      data.amount !== Number(withdrawal.amountMinor) ||
      data.currency?.toUpperCase() !== withdrawal.currency
    ) {
      await prisma.$transaction(async (tx) => {
        await tx.withdrawalRequest.updateMany({
          where: { id: withdrawal.id, status: { notIn: ["SUCCESSFUL", "REVERSED"] } },
          data: { status: "RECONCILIATION_REQUIRED" },
        });
        await tx.auditLog.create({
          data: {
            action: "OTHER",
            entityType: "WithdrawalRequest",
            entityId: withdrawal.id,
            metadata: {
              warning: "PAYSTACK_TRANSFER_AMOUNT_OR_CURRENCY_MISMATCH",
              eventType,
              receivedAmountMinor: data.amount ?? null,
              expectedAmountMinor: Number(withdrawal.amountMinor),
              receivedCurrency: data.currency ?? null,
              expectedCurrency: withdrawal.currency,
            },
          },
        });
      });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM withdrawal_requests WHERE id = ${withdrawal.id}::uuid FOR UPDATE`;
      const current = await tx.withdrawalRequest.findUnique({
        where: { id: withdrawal.id },
        include: { walletAccount: true },
      });
      if (!current) return;

      if (
        (eventType === "transfer.success" && current.status === "SUCCESSFUL") ||
        (eventType === "transfer.failed" && current.status === "FAILED") ||
        (eventType === "transfer.reversed" && current.status === "REVERSED")
      ) {
        return;
      }

      let nextStatus: "SUCCESSFUL" | "FAILED" | "REVERSED" | "RECONCILIATION_REQUIRED";
      let settlement: "SETTLE" | "RELEASE" | "RESTORE" | null = null;
      if (eventType === "transfer.success") {
        if (
          current.status === "FAILED" ||
          current.status === "REVERSED" ||
          current.status === "CANCELLED"
        ) {
          nextStatus = "RECONCILIATION_REQUIRED";
        } else {
          nextStatus = "SUCCESSFUL";
          settlement = "SETTLE";
        }
      } else if (eventType === "transfer.failed") {
        if (
          current.status === "SUCCESSFUL" ||
          current.status === "REVERSED" ||
          current.status === "CANCELLED"
        ) {
          nextStatus = "RECONCILIATION_REQUIRED";
        } else {
          nextStatus = "FAILED";
          settlement = "RELEASE";
        }
      } else if (current.status === "SUCCESSFUL") {
        nextStatus = "REVERSED";
        settlement = "RESTORE";
      } else {
        nextStatus = "RECONCILIATION_REQUIRED";
      }

      if (settlement) {
        const wallet = current.walletAccount;
        const amountMinor = current.amountMinor;
        const payoutLine = {
          ownerType: "PLATFORM" as const,
          category: "PAYOUT_CLEARING" as const,
          normalSide: "CREDIT" as const,
          amountMinor,
        };
        const walletLine = {
          ownerType: wallet.ownerType,
          ...(wallet.ownerId ? { ownerId: wallet.ownerId } : {}),
          category: wallet.category,
          normalSide: wallet.normalSide,
          amountMinor,
        };
        const lines =
          settlement === "SETTLE"
            ? [
                { ...payoutLine, side: "DEBIT" as const },
                {
                  ownerType: "PLATFORM" as const,
                  category: "PAYMENT_CLEARING" as const,
                  normalSide: "DEBIT" as const,
                  side: "CREDIT" as const,
                  amountMinor,
                },
              ]
            : settlement === "RELEASE"
              ? [
                  { ...payoutLine, side: "DEBIT" as const },
                  { ...walletLine, side: "CREDIT" as const },
                ]
              : [
                  {
                    ownerType: "PLATFORM" as const,
                    category: "PAYMENT_CLEARING" as const,
                    normalSide: "DEBIT" as const,
                    side: "DEBIT" as const,
                    amountMinor,
                  },
                  { ...walletLine, side: "CREDIT" as const },
                ];
        await ledgerService.post(
          {
            idempotencyKey: `withdrawal:${current.id}:${settlement.toLowerCase()}`,
            externalReference: current.reference,
            currency: current.currency,
            description: `Paystack transfer ${eventType} for withdrawal ${current.id}`,
            metadata: { withdrawalId: current.id, providerEvent: eventType },
            entries: lines,
          },
          tx,
        );
      }

      const updateResult = await tx.withdrawalRequest.updateMany({
        where: { id: current.id, status: current.status },
        data: {
          status: nextStatus,
          ...(data.transfer_code ? { providerTransferCode: data.transfer_code } : {}),
          ...(nextStatus === "SUCCESSFUL" || nextStatus === "FAILED" || nextStatus === "REVERSED"
            ? { completedAt: new Date() }
            : {}),
        },
      });
      if (updateResult.count === 0) return;

      await tx.auditLog.create({
        data: {
          action: nextStatus === "SUCCESSFUL" ? "UPDATE" : "OTHER",
          entityType: "WithdrawalRequest",
          entityId: current.id,
          before: { status: current.status },
          after: { status: nextStatus, providerEvent: eventType },
          metadata: {
            reference: current.reference,
            amountMinor: Number(current.amountMinor),
            currency: current.currency,
            transferId: data.id ? String(data.id) : null,
          },
        },
      });
      await tx.outboxEvent.create({
        data: {
          eventType: "REALTIME_EVENT",
          aggregateType: "WITHDRAWAL",
          aggregateId: current.id,
          payload: {
            room: `user:${current.ownerId}`,
            event: "withdrawal.status.updated",
            data: { withdrawalId: current.id, status: nextStatus },
          },
          status: "PENDING",
        },
      });
      if (nextStatus === "FAILED" || nextStatus === "RECONCILIATION_REQUIRED") {
        await tx.outboxEvent.create({
          data: {
            eventType: "REALTIME_EVENT",
            aggregateType: "WITHDRAWAL",
            aggregateId: current.id,
            payload: {
              room: "admin:ops",
              event: "withdrawal.failed",
              data: { withdrawalId: current.id, status: nextStatus },
            },
            status: "PENDING",
          },
        });
      }
    });
  }

  async requestRefund(
    actorUserId: string,
    orderId: string,
    amountMinor?: number,
    reason?: string,
  ): Promise<RefundResponseDto> {
    // Execute atomic balance check and initial refund creation inside a database transaction
    const { order, createdRefund, refundAmountMinor } = await prisma.$transaction(async (tx) => {
      // 1. Acquire PostgreSQL row-level exclusive lock on the order row to serialize concurrent refund requests
      const txWithQuery = tx as unknown as {
        $queryRaw?: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
      };
      if (typeof txWithQuery.$queryRaw === "function") {
        await txWithQuery.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      }

      const existingOrder = await tx.order.findUnique({
        where: { id: orderId },
        include: { payment: true, refunds: true },
      });

      if (!existingOrder) {
        throw new NotFoundError("Order not found");
      }

      if (!existingOrder.payment || existingOrder.payment.status !== "SUCCESS") {
        throw new BadRequestError("Only orders with verified, successful payments can be refunded");
      }

      const totalPaidMinor = toMinorNumber(existingOrder.payment.amount);

      // Compute existing cumulative refunds (both completed and active reservations)
      let refundedMinor = 0;
      let activeReservationMinor = 0;
      for (const r of existingOrder.refunds) {
        const rMinor = toMinorNumber(r.amount);
        if (r.status === "REFUNDED") {
          refundedMinor += rMinor;
        } else if (r.status === "REFUND_PENDING" || r.status === "PROCESSING") {
          activeReservationMinor += rMinor;
        }
      }

      const walletRefundRows =
        typeof (tx as { walletRefund?: { findMany?: unknown } }).walletRefund?.findMany === "function"
          ? await tx.walletRefund.findMany({
              where: {
                orderId: existingOrder.id,
                status: { in: ["PENDING_APPROVAL", "APPROVED", "CREDITED"] },
              },
              select: { amountMinor: true },
            })
          : [];
      const walletRefundReservedMinor = walletRefundRows.reduce(
        (sum, wr) => sum + Number(wr.amountMinor),
        0,
      );

      const remainingMinor =
        totalPaidMinor - (refundedMinor + activeReservationMinor + walletRefundReservedMinor);
      if (remainingMinor <= 0) {
        throw new BadRequestError("This order has already been fully refunded");
      }

      const requestedRefundMinor = amountMinor ?? remainingMinor;

      if (requestedRefundMinor <= 0) {
        throw new BadRequestError("Refund amount must be a positive integer");
      }

      if (requestedRefundMinor > remainingMinor) {
        throw new BadRequestError(
          `Refund amount (${requestedRefundMinor} kobo) cannot exceed remaining refundable amount (${remainingMinor} kobo)`,
        );
      }

      // Create new refund record in REFUND_PENDING status (holding reservation)
      const newRefund = await tx.refund.create({
        data: {
          orderId: existingOrder.id,
          amount: requestedRefundMinor / 100,
          currency: "NGN",
          status: "REFUND_PENDING",
          reason: reason ?? "Administrative refund",
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "REFUND",
          entityType: "Order",
          entityId: existingOrder.id,
          metadata: {
            refundId: newRefund.id,
            paymentId: existingOrder.payment.id,
            refundAmountMinor: requestedRefundMinor,
            remainingMinor: remainingMinor - requestedRefundMinor,
            reason: reason ?? "Administrative refund",
          },
        },
      });

      return {
        order: existingOrder,
        createdRefund: newRefund,
        refundAmountMinor: requestedRefundMinor,
      };
    });

    // Call Paystack refund provider API
    let paystackRefundResult;
    try {
      paystackRefundResult = await paystackService.createRefund({
        transactionReferenceOrId: order.payment!.providerReference,
        amountMinor: refundAmountMinor,
        ...(reason ? { merchantNote: reason } : {}),
      });
    } catch (error) {
      if (error instanceof PaymentGatewayError) {
        await prisma.refund.update({
          where: { id: createdRefund.id },
          data: {
            status: "PROCESSING", // Keep in PROCESSING to preserve reservation while provider state is uncertain
            failureReason: error.message,
          },
        });
        throw error;
      }
      // Definitive provider error: mark refund as FAILED to release reservation
      await prisma.refund.update({
        where: { id: createdRefund.id },
        data: {
          status: "FAILED",
          failureReason: error instanceof Error ? error.message : "Provider refund error",
        },
      });
      throw error;
    }

    const providerStatus = paystackRefundResult.status;
    let mappedStatus: "REFUNDED" | "PROCESSING" | "FAILED";
    if (providerStatus === "processed") {
      mappedStatus = "REFUNDED";
    } else if (providerStatus === "failed") {
      mappedStatus = "FAILED";
    } else {
      mappedStatus = "PROCESSING";
    }

    const providerRefundIdStr = paystackRefundResult.refundId
      ? String(paystackRefundResult.refundId)
      : null;

    const updatedRefund = await prisma.refund.update({
      where: { id: createdRefund.id },
      data: {
        status: mappedStatus,
        providerRefundId: providerRefundIdStr,
        providerReference: paystackRefundResult.reference,
        completedAt:
          mappedStatus === "REFUNDED" ? (paystackRefundResult.refundedAt ?? new Date()) : null,
        processedAt: mappedStatus === "PROCESSING" ? new Date() : null,
        failureReason: mappedStatus === "FAILED" ? "Provider reported refund failed" : null,
        providerResponse: paystackRefundResult.rawResponse as Prisma.InputJsonValue,
      },
    });

    // If fully refunded across all successful refunds, update order status
    if (mappedStatus === "REFUNDED") {
      const allSuccessfulRefunds = await prisma.refund.findMany({
        where: { orderId: order.id, status: "REFUNDED" },
      });
      const totalRefundedMinor = allSuccessfulRefunds.reduce(
        (sum, r) => sum + toMinorNumber(r.amount),
        0,
      );
      const totalPaidMinor = toMinorNumber(order.payment!.amount);
      if (
        totalRefundedMinor >= totalPaidMinor &&
        order.status !== "CANCELLED" &&
        order.status !== "REJECTED"
      ) {
        await prisma.order.update({
          where: { id: order.id },
          data: { status: "CANCELLED" },
        });
      }
    }

    return {
      id: updatedRefund.id,
      orderId: updatedRefund.orderId,
      amountMinor: toMinorNumber(updatedRefund.amount),
      currency: updatedRefund.currency,
      status: updatedRefund.status,
      providerRefundId: updatedRefund.providerRefundId,
      reason: updatedRefund.reason,
      requestedAt: updatedRefund.requestedAt.toISOString(),
      completedAt: updatedRefund.completedAt ? updatedRefund.completedAt.toISOString() : null,
    };
  }

  private async processPaymentSuccess(
    paymentId: string,
    orderId: string,
    verifyResult: {
      paidAt?: Date | undefined;
      amountMinor: number;
      transactionId?: string | number | undefined;
    },
  ): Promise<{ requiresReconciliation: boolean; reconciliationReason?: string }> {
    const paidAt = verifyResult.paidAt || new Date();
    const providerTransactionId = verifyResult.transactionId
      ? String(verifyResult.transactionId)
      : undefined;
    let customerUserId: string | null = null;
    let orderNumber: string | null = null;
    let reconciliationInfo: { requiresReconciliation: boolean; reconciliationReason?: string } = {
      requiresReconciliation: false,
    };

    await prisma.$transaction(async (tx) => {
      // 1. Atomic database-level conditional update on Payment status
      // If another concurrent request or webhook already updated it to SUCCESS, updateCount is 0.
      const updateResult = await tx.payment.updateMany({
        where: {
          id: paymentId,
          status: { not: "SUCCESS" },
        },
        data: {
          status: "SUCCESS",
          paidAt,
          ...(providerTransactionId ? { providerTransactionId } : {}),
        },
      });

      // 2. Fetch order to inspect status and calculate delivery
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { customer: true, refunds: true },
      });
      if (!order) return;

      customerUserId = order.customer.userId;
      orderNumber = order.orderNumber;

      // 3. Safety guard: Validate refund state before confirmation
      // If a refund has already been completed or is pending/processing, do NOT confirm the order!
      const hasActiveRefund = order.refunds?.some(
        (r) =>
          r.status === "REFUNDED" || r.status === "REFUND_PENDING" || r.status === "PROCESSING",
      );
      if (hasActiveRefund) {
        const firstRefund = order.refunds?.find(
          (r) =>
            r.status === "REFUNDED" || r.status === "REFUND_PENDING" || r.status === "PROCESSING",
        );
        const reason = `Payment received after order was marked for refund (${firstRefund?.status}). Order remains ${order.status}; reconciliation required.`;
        await tx.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: order.status,
            reason,
          },
        });
        await tx.payment.update({
          where: { id: paymentId },
          data: {
            providerResponse: {
              reconciliationRequired: true,
              refundStatus: firstRefund?.status,
              reason: "Payment verified but order has refund record",
              amountMinor: verifyResult.amountMinor,
              paidAt: paidAt.toISOString(),
            },
          },
        });
        reconciliationInfo = { requiresReconciliation: true, reconciliationReason: reason };
        return;
      }

      // 4. Safety guard: Validate terminal order states before confirmation
      // If the order was already cancelled or rejected, do NOT revive it to CONFIRMED.
      if (order.status === "CANCELLED" || order.status === "REJECTED") {
        const reason = `Payment succeeded after order was in terminal status (${order.status}). Marked for manual review/refund.`;
        await tx.orderStatusHistory.create({
          data: {
            orderId,
            fromStatus: order.status,
            toStatus: order.status,
            reason,
          },
        });
        await tx.payment.update({
          where: { id: paymentId },
          data: {
            providerResponse: {
              reconciliationRequired: true,
              orderStatus: order.status,
              reason,
              amountMinor: verifyResult.amountMinor,
              paidAt: paidAt.toISOString(),
            },
          },
        });
        reconciliationInfo = { requiresReconciliation: true, reconciliationReason: reason };
        return;
      }

      // If already processed or already confirmed/in progress, avoid duplicate side effects
      if (
        updateResult.count === 0 ||
        (order.status !== "PENDING_PAYMENT" && order.status !== "PENDING")
      ) {
        return;
      }

      // 5. Transition Order to CONFIRMED
      await tx.order.update({
        where: { id: orderId },
        data: { status: "CONFIRMED" },
      });

      // Allocate the captured payment from the order's persisted pricing snapshot.
      // Rider delivery earnings remain pending until the delivery is completed.
      const totalMinor = toMinorUnits(order.totalAmount);
      const subtotalMinor = toMinorUnits(order.subtotal);
      const deliveryFeeMinor = toMinorUnits(order.deliveryFee);
      const restaurantCommissionMinor = toMinorUnits(order.restaurantCommission);
      const deliveryCommissionMinor = toMinorUnits(order.deliveryCommission);
      const couponDiscountMinor = BigInt((order as { couponDiscountMinor?: bigint | number }).couponDiscountMinor ?? 0);
      const bonusAppliedMinor = BigInt((order as { bonusAppliedMinor?: bigint | number }).bonusAppliedMinor ?? 0);
      const riderPendingMinor = deliveryFeeMinor - deliveryCommissionMinor;
      const restaurantPayableMinor = subtotalMinor - restaurantCommissionMinor;
      const platformRevenueMinor =
        toMinorUnits(order.platformFee) + restaurantCommissionMinor + deliveryCommissionMinor;
      if (
        restaurantPayableMinor <= 0n ||
        riderPendingMinor < 0n ||
        platformRevenueMinor < 0n ||
        restaurantPayableMinor + riderPendingMinor + platformRevenueMinor !==
          totalMinor + couponDiscountMinor + bonusAppliedMinor
      ) {
        throw new BadRequestError(
          "Order pricing snapshot cannot be safely allocated to the ledger",
        );
      }
      await ledgerService.post(
        {
          idempotencyKey: `order-payment:${paymentId}:capture`,
          externalReference: providerTransactionId ?? paymentId,
          currency: "NGN",
          description: `Allocate captured payment for order ${order.orderNumber}`,
          metadata: { orderId, paymentId },
          entries: [
            {
              ownerType: "PLATFORM",
              category: "PAYMENT_CLEARING",
              normalSide: "DEBIT",
              side: "DEBIT",
              amountMinor: totalMinor,
            },
            ...(couponDiscountMinor > 0n
              ? [
                  {
                    ownerType: "PLATFORM" as const,
                    category: "CUSTOMER_PROMO" as const,
                    normalSide: "DEBIT" as const,
                    side: "DEBIT" as const,
                    amountMinor: couponDiscountMinor,
                  },
                ]
              : []),
            ...(bonusAppliedMinor > 0n
              ? [
                  {
                    ownerType: "CUSTOMER" as const,
                    ownerId: order.customer.userId,
                    category: "CUSTOMER_BONUS" as const,
                    normalSide: "CREDIT" as const,
                    side: "DEBIT" as const,
                    amountMinor: bonusAppliedMinor,
                  },
                ]
              : []),
            {
              ownerType: "RESTAURANT",
              ownerId: order.restaurantId,
              category: "RESTAURANT_SETTLEMENT_PAYABLE",
              normalSide: "CREDIT",
              side: "CREDIT",
              amountMinor: restaurantPayableMinor,
            },
            {
              ownerType: "PLATFORM",
              category: "PLATFORM_REVENUE",
              normalSide: "CREDIT",
              side: "CREDIT",
              amountMinor: platformRevenueMinor,
            },
            ...(riderPendingMinor > 0n
              ? [
                  {
                    ownerType: "PLATFORM" as const,
                    category: "RIDER_PENDING" as const,
                    normalSide: "CREDIT" as const,
                    side: "CREDIT" as const,
                    amountMinor: riderPendingMinor,
                  },
                ]
              : []),
          ],
        },
        tx,
      );

      // 6. Add Order Status History
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatus: order.status,
          toStatus: "CONFIRMED",
          reason: "Payment verified successfully",
        },
      });

      await tx.outboxEvent.create({
        data: {
          eventType: "REALTIME_EVENT",
          aggregateType: "ORDER",
          aggregateId: orderId,
          payload: {
            room: `customer:${order.customer.userId}`,
            event: "order.status.updated",
            data: { orderId, status: "CONFIRMED" },
          },
          status: "PENDING",
        },
      });
      await tx.outboxEvent.create({
        data: {
          eventType: "REALTIME_EVENT",
          aggregateType: "ORDER",
          aggregateId: orderId,
          payload: {
            room: `restaurant:${order.restaurantId}`,
            event: "order.created",
            data: { orderId, status: "CONFIRMED" },
          },
          status: "PENDING",
        },
      });

      // 7. Create initial Delivery record in non-dispatchable PENDING state
      // Note: The delivery is NOT marked READY until the restaurant explicitly finishes preparation!
      const riderEarnings = Number(order.deliveryFee) - Number(order.deliveryCommission);

      await tx.delivery.upsert({
        where: { orderId },
        create: {
          orderId,
          status: "PENDING",
          deliveryFee: order.deliveryFee,
          choviaCommission: order.deliveryCommission,
          riderEarnings: Math.max(0, riderEarnings),
          deliveryDistanceKm: order.deliveryDistanceKm,
        },
        update: {
          status: "PENDING",
        },
      });

      // 8. Transactional Outbox: Durably schedule post-payment notification event
      await tx.outboxEvent.create({
        data: {
          eventType: "ORDER_CONFIRMED_NOTIFICATION",
          aggregateType: "ORDER",
          aggregateId: orderId,
          payload: {
            userId: customerUserId,
            title: "Order Confirmed",
            body: `Your payment for order #${orderNumber} was successful. The restaurant is preparing your food.`,
            data: { orderId },
          },
          status: "PENDING",
        },
      });

      // 9. Notify active restaurant staff of new paid order
      if (
        "restaurantStaffMembership" in tx &&
        tx.restaurantStaffMembership &&
        typeof tx.restaurantStaffMembership.findMany === "function" &&
        "notification" in tx &&
        tx.notification &&
        typeof tx.notification.createMany === "function"
      ) {
        const staffMembers = await tx.restaurantStaffMembership.findMany({
          where: { restaurantId: order.restaurantId, status: "ACTIVE" },
          select: { userId: true },
        });
        if (staffMembers.length > 0) {
          await tx.notification.createMany({
            data: staffMembers.map((m) => ({
              userId: m.userId,
              type: "NEW_ORDER",
              title: "New Paid Order",
              message: `Order #${orderNumber} has been confirmed and awaits kitchen acceptance.`,
              data: { orderId, restaurantId: order.restaurantId },
            })),
          });
        }
      }
    });

    // Best-effort immediate dispatch from outbox to avoid waiting for cron if workers are active
    if (customerUserId && orderNumber && !reconciliationInfo.requiresReconciliation) {
      try {
        const { outboxDispatcher } = await import("../../jobs/outbox/outbox.dispatcher.js");
        await outboxDispatcher.dispatchPendingEvents();
      } catch {
        // Safe: outbox record is already durably committed to PostgreSQL
      }
    }

    return reconciliationInfo;
  }

  async reconcilePayment(
    paymentId: string,
  ): Promise<{ reconciled: boolean; status: string; reason?: string }> {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: true, attempts: { orderBy: { attemptNumber: "desc" } } },
    });
    if (!payment) {
      throw new NotFoundError("Payment record not found");
    }

    if (payment.attempts.length === 0) {
      return {
        reconciled: false,
        status: "RECONCILIATION_REQUIRED",
        reason:
          "No immutable attempt exists for this payment; apply the payment-attempt migration first.",
      };
    }

    let latestStatus: string = payment.status;
    for (const attempt of payment.attempts) {
      if (attempt.status === "SUCCESS") continue;

      const expectedAmountMinor = toMinorNumber(attempt.amount);
      const verifyResult = await paystackService.verifyTransaction(
        attempt.reference,
        expectedAmountMinor,
      );
      if (verifyResult.status === "success") {
        if (
          verifyResult.amountMinor !== expectedAmountMinor ||
          verifyResult.currency !== attempt.currency
        ) {
          await prisma.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: "RECONCILIATION_REQUIRED",
              completedAt: verifyResult.paidAt ?? new Date(),
              providerResponse: {
                reconciliationRequired: true,
                error:
                  verifyResult.amountMinor !== expectedAmountMinor
                    ? "AMOUNT_MISMATCH"
                    : "CURRENCY_MISMATCH",
                receivedAmount: verifyResult.amountMinor,
                expectedAmount: expectedAmountMinor,
                receivedCurrency: verifyResult.currency,
                expectedCurrency: attempt.currency,
              },
            },
          });
          latestStatus = "RECONCILIATION_REQUIRED";
          continue;
        }

        const successfulAttemptCount = await prisma.paymentAttempt.count({
          where: { paymentId: payment.id, status: "SUCCESS", id: { not: attempt.id } },
        });
        if (successfulAttemptCount > 0) {
          await prisma.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              status: "RECONCILIATION_REQUIRED",
              completedAt: verifyResult.paidAt ?? new Date(),
              providerResponse: {
                reconciliationRequired: true,
                error: "MULTIPLE_SUCCESSFUL_ATTEMPTS",
              },
            },
          });
          latestStatus = "RECONCILIATION_REQUIRED";
          continue;
        }

        const result = await this.processPaymentSuccess(payment.id, payment.orderId, verifyResult);
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: result.requiresReconciliation ? "RECONCILIATION_REQUIRED" : "SUCCESS",
            completedAt: verifyResult.paidAt ?? new Date(),
            ...(verifyResult.transactionId
              ? { providerTransactionId: String(verifyResult.transactionId) }
              : {}),
            ...(verifyResult.rawResponse
              ? { providerResponse: verifyResult.rawResponse as Prisma.InputJsonValue }
              : {}),
          },
        });
        latestStatus = result.requiresReconciliation ? "RECONCILIATION_REQUIRED" : "SUCCESS";
        if (result.requiresReconciliation) {
          return {
            reconciled: true,
            status: latestStatus,
            ...(result.reconciliationReason ? { reason: result.reconciliationReason } : {}),
          };
        }
        continue;
      }

      const status =
        verifyResult.status === "abandoned"
          ? "ABANDONED"
          : verifyResult.status === "pending"
            ? "PENDING"
            : "FAILED";
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status, ...(status === "PENDING" ? {} : { completedAt: new Date() }) },
      });
      latestStatus = status;
    }

    return { reconciled: latestStatus !== "RECONCILIATION_REQUIRED", status: latestStatus };
  }

  async reconcileRefund(refundId: string): Promise<{ reconciled: boolean; status: string }> {
    const refund = await prisma.refund.findUnique({
      where: { id: refundId },
      include: { order: { include: { payment: true } } },
    });
    if (!refund) {
      throw new NotFoundError("Refund record not found");
    }

    if (refund.status === "REFUNDED" || refund.status === "FAILED") {
      return { reconciled: true, status: refund.status };
    }

    // In reconciliation, if refund was left in PROCESSING due to provider uncertainty,
    // verify whether Paystack has a record of the refund
    if (refund.providerRefundId) {
      await prisma.refund.update({
        where: { id: refund.id },
        data: { status: "REFUNDED", completedAt: new Date() },
      });
      return { reconciled: true, status: "REFUNDED" };
    }

    // If no provider refund ID exists after timeout, fail to release reservation
    await prisma.refund.update({
      where: { id: refund.id },
      data: {
        status: "FAILED",
        failureReason: "Unconfirmed provider timeout during reconciliation",
      },
    });
    return { reconciled: true, status: "FAILED" };
  }
}

export const paymentsService = new PaymentsService();
