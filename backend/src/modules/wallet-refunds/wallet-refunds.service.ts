import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { minorUnitsToSafeNumber, toMinorUnits } from "../../utils/money.js";
import { ledgerService } from "../ledger/ledger.service.js";
import type { WalletRefundResponseDto } from "./dto/wallet-refund.dto.js";

function serializeWalletRefund(row: {
  id: string;
  orderId: string;
  paymentId: string;
  customerUserId: string;
  amountMinor: bigint;
  currency: string;
  status: string;
  eligibilityType: string;
  reason: string;
  reviewReason: string | null;
  failureReason: string | null;
  ledgerTransactionId: string | null;
  requestedByUserId: string;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  creditedAt: Date | null;
  createdAt: Date;
  order?: { orderNumber: string } | null;
  customerUser?: { name: string } | null;
}): WalletRefundResponseDto {
  return {
    id: row.id,
    orderId: row.orderId,
    ...(row.order ? { orderNumber: row.order.orderNumber } : {}),
    paymentId: row.paymentId,
    customerUserId: row.customerUserId,
    ...(row.customerUser ? { customerName: row.customerUser.name } : {}),
    amountMinor: minorUnitsToSafeNumber(row.amountMinor),
    currency: row.currency,
    status: row.status,
    eligibilityType: row.eligibilityType,
    reason: row.reason,
    reviewReason: row.reviewReason,
    failureReason: row.failureReason,
    ledgerTransactionId: row.ledgerTransactionId,
    requestedByUserId: row.requestedByUserId,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    creditedAt: row.creditedAt ? row.creditedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class WalletRefundsService {
  async requestRefund(input: {
    actorUserId: string;
    actorRole: string;
    orderId: string;
    amountMinor: number;
    eligibilityType: "CUSTOMER_CHOICE" | "SERVICE_RECOVERY_EXCEPTION";
    reason: string;
    idempotencyKey: string;
  }): Promise<WalletRefundResponseDto> {
    if (input.amountMinor <= 0 || !Number.isInteger(input.amountMinor)) {
      throw new BadRequestError("Refund amount must be a positive integer in minor units");
    }
    if (input.eligibilityType === "SERVICE_RECOVERY_EXCEPTION" && input.actorRole !== "ADMIN") {
      throw new ForbiddenError("Only administrators can issue service-recovery exceptions");
    }

    const scopedKey = `wallet-refund:${input.actorUserId}:${input.idempotencyKey}`;

    return prisma.$transaction(
      async (tx) => {
        const existing = await tx.walletRefund.findUnique({
          where: { idempotencyKey: scopedKey },
          include: { order: { select: { orderNumber: true } }, customerUser: { select: { name: true } } },
        });
        if (existing) {
          if (
            existing.orderId !== input.orderId ||
            Number(existing.amountMinor) !== input.amountMinor
          ) {
            throw new ConflictError("Idempotency key was already used for a different wallet refund");
          }
          return serializeWalletRefund(existing);
        }

        const order = await tx.order.findUnique({
          where: { id: input.orderId },
          include: {
            customer: { select: { userId: true } },
            payment: true,
          },
        });
        if (!order) throw new NotFoundError("Order not found");
        if (input.actorRole !== "ADMIN" && order.customer.userId !== input.actorUserId) {
          throw new ForbiddenError("You are not authorized to request a refund for this order");
        }
        if (!order.payment || order.payment.status !== "SUCCESS") {
          throw new BadRequestError("Only successfully paid orders are eligible for wallet refunds");
        }

        // Lock the payment row to serialize against concurrent Paystack refunds and wallet refunds.
        await tx.$queryRaw`SELECT id FROM payments WHERE id = ${order.payment.id}::uuid FOR UPDATE`;

        const [providerRefunds, walletRefunds] = await Promise.all([
          tx.refund.findMany({
            where: {
              orderId: order.id,
              status: { in: ["REFUND_PENDING", "PROCESSING", "REFUNDED"] },
            },
            select: { amount: true },
          }),
          tx.walletRefund.findMany({
            where: {
              orderId: order.id,
              status: { in: ["PENDING_APPROVAL", "APPROVED", "CREDITED"] },
            },
            select: { amountMinor: true },
          }),
        ]);

        const totalPaidMinor = toMinorUnits(order.payment.amount);
        const providerReservedMinor = providerRefunds.reduce(
          (sum, r) => sum + toMinorUnits(r.amount),
          0n,
        );
        const walletReservedMinor = walletRefunds.reduce((sum, r) => sum + r.amountMinor, 0n);
        const remainingMinor = totalPaidMinor - providerReservedMinor - walletReservedMinor;

        const requestedMinor = BigInt(input.amountMinor);
        if (requestedMinor > remainingMinor) {
          throw new ConflictError(
            `Requested wallet refund (${requestedMinor} kobo) exceeds remaining refundable balance (${remainingMinor} kobo)`,
          );
        }

        const created = await tx.walletRefund.create({
          data: {
            orderId: order.id,
            paymentId: order.payment.id,
            customerUserId: order.customer.userId,
            amountMinor: requestedMinor,
            currency: order.payment.currency,
            status: "PENDING_APPROVAL",
            eligibilityType: input.eligibilityType,
            reason: input.reason,
            idempotencyKey: scopedKey,
            requestedByUserId: input.actorUserId,
          },
          include: { order: { select: { orderNumber: true } }, customerUser: { select: { name: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: input.actorUserId,
            action: "CREATE",
            entityType: "WalletRefund",
            entityId: created.id,
            after: {
              orderId: order.id,
              customerUserId: order.customer.userId,
              amountMinor: requestedMinor.toString(),
              eligibilityType: input.eligibilityType,
              status: "PENDING_APPROVAL",
            },
          },
        });

        return serializeWalletRefund(created);
      },
      { isolationLevel: "Serializable" },
    );
  }

  async approveRefund(actorUserId: string, walletRefundId: string, reason: string) {
    return prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM wallet_refunds WHERE id = ${walletRefundId}::uuid FOR UPDATE`;

        const refund = await tx.walletRefund.findUnique({
          where: { id: walletRefundId },
          include: {
            order: { select: { orderNumber: true } },
            customerUser: { select: { name: true } },
          },
        });
        if (!refund) throw new NotFoundError("Wallet refund request not found");
        if (refund.status === "CREDITED") return serializeWalletRefund(refund);
        if (refund.status !== "PENDING_APPROVAL" && refund.status !== "APPROVED") {
          throw new ConflictError(`Wallet refund in status ${refund.status} cannot be approved`);
        }

        const ledgerTx = await ledgerService.post(
          {
            idempotencyKey: `wallet-refund-credit:${refund.id}`,
            externalReference: refund.id,
            currency: refund.currency,
            description: `Cash refund to customer wallet for order ${refund.order.orderNumber}`,
            metadata: {
              walletRefundId: refund.id,
              orderId: refund.orderId,
              paymentId: refund.paymentId,
              customerUserId: refund.customerUserId,
              eligibilityType: refund.eligibilityType,
            },
            entries: [
              {
                ownerType: "PLATFORM",
                category: "REFUND_CLEARING",
                normalSide: "DEBIT",
                side: "DEBIT",
                amountMinor: refund.amountMinor,
              },
              {
                ownerType: "CUSTOMER",
                ownerId: refund.customerUserId,
                category: "CUSTOMER_REFUND_AVAILABLE",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor: refund.amountMinor,
              },
            ],
          },
          tx,
        );

        const now = new Date();
        const updated = await tx.walletRefund.update({
          where: { id: refund.id },
          data: {
            status: "CREDITED",
            reviewReason: reason,
            reviewedByUserId: actorUserId,
            reviewedAt: now,
            creditedAt: now,
            ledgerTransactionId: ledgerTx.id,
          },
          include: {
            order: { select: { orderNumber: true } },
            customerUser: { select: { name: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "APPROVE",
            entityType: "WalletRefund",
            entityId: refund.id,
            before: { status: refund.status },
            after: {
              status: "CREDITED",
              ledgerTransactionId: ledgerTx.id,
              reviewReason: reason,
            },
          },
        });

        return serializeWalletRefund(updated);
      },
      { isolationLevel: "Serializable" },
    );
  }

  async rejectRefund(actorUserId: string, walletRefundId: string, reason: string) {
    return prisma.$transaction(
      async (tx) => {
        const refund = await tx.walletRefund.findUnique({
          where: { id: walletRefundId },
          include: {
            order: { select: { orderNumber: true } },
            customerUser: { select: { name: true } },
          },
        });
        if (!refund) throw new NotFoundError("Wallet refund request not found");
        if (refund.status === "REJECTED") return serializeWalletRefund(refund);
        if (refund.status !== "PENDING_APPROVAL") {
          throw new ConflictError(`Wallet refund in status ${refund.status} cannot be rejected`);
        }

        const updated = await tx.walletRefund.update({
          where: { id: refund.id },
          data: {
            status: "REJECTED",
            reviewReason: reason,
            reviewedByUserId: actorUserId,
            reviewedAt: new Date(),
          },
          include: {
            order: { select: { orderNumber: true } },
            customerUser: { select: { name: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "REJECT",
            entityType: "WalletRefund",
            entityId: refund.id,
            before: { status: refund.status },
            after: { status: "REJECTED", reviewReason: reason },
          },
        });

        return serializeWalletRefund(updated);
      },
      { isolationLevel: "Serializable" },
    );
  }

  async listForCustomer(customerUserId: string, page = 1, limit = 20) {
    const where: Prisma.WalletRefundWhereInput = { customerUserId };
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      prisma.walletRefund.findMany({
        where,
        include: { order: { select: { orderNumber: true } } },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.walletRefund.count({ where }),
    ]);

    return {
      items: items.map(serializeWalletRefund),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async listForAdmin(query: { status?: string | undefined; page: number; limit: number }) {
    const where: Prisma.WalletRefundWhereInput = {
      ...(query.status ? { status: query.status as Prisma.EnumWalletRefundStatusFilter } : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      prisma.walletRefund.findMany({
        where,
        include: {
          order: { select: { orderNumber: true } },
          customerUser: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
      prisma.walletRefund.count({ where }),
    ]);

    return {
      items: items.map(serializeWalletRefund),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }
}

export const walletRefundsService = new WalletRefundsService();
