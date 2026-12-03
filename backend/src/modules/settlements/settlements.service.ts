import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { paystackService } from "../../integrations/paystack/paystack.service.js";
import { decryptSensitiveValue, encryptSensitiveValue } from "../../utils/encryption.js";
import { minorUnitsToSafeNumber, toMinorUnits } from "../../utils/money.js";
import { ledgerService } from "../ledger/ledger.service.js";
import type {
  GenerateWeeklySettlementsRequestDto,
  ListSettlementsQueryDto,
  SettlementResponseDto,
} from "./dto/settlement.dto.js";

export const RECONCILIATION_HOLD_DAYS = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDateUtc(dateStr: string): Date {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestError(`Invalid date: ${dateStr}`);
  }
  return date;
}

function endOfUtcDay(date: Date): Date {
  return new Date(date.getTime() + MS_PER_DAY - 1);
}

function serializeSettlement(
  row: {
    id: string;
    restaurantId: string;
    periodStart: Date;
    periodEnd: Date;
    grossMinor: bigint;
    commissionMinor: bigint;
    adjustmentMinor: bigint;
    netPayableMinor: bigint;
    currency: string;
    status: string;
    payoutReference: string | null;
    providerTransferCode: string | null;
    bankAccountId: string | null;
    ledgerTransactionId: string | null;
    reviewReason: string | null;
    failureReason: string | null;
    reviewedByUserId: string | null;
    reviewedAt: Date | null;
    processedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    restaurant?: { name: string } | null;
    _count?: { lines: number };
    lines?: Array<{
      id: string;
      orderId: string;
      captureLedgerTransactionId: string;
      grossMinor: bigint;
      commissionMinor: bigint;
      netPayableMinor: bigint;
      createdAt: Date;
      order?: { orderNumber: string } | null;
    }>;
  },
): SettlementResponseDto {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    ...(row.restaurant ? { restaurantName: row.restaurant.name } : {}),
    periodStart: row.periodStart.toISOString().slice(0, 10),
    periodEnd: row.periodEnd.toISOString().slice(0, 10),
    grossMinor: minorUnitsToSafeNumber(row.grossMinor),
    commissionMinor: minorUnitsToSafeNumber(row.commissionMinor),
    adjustmentMinor: minorUnitsToSafeNumber(row.adjustmentMinor),
    netPayableMinor: minorUnitsToSafeNumber(row.netPayableMinor),
    currency: row.currency,
    status: row.status,
    payoutReference: row.payoutReference,
    providerTransferCode: row.providerTransferCode,
    bankAccountId: row.bankAccountId,
    ledgerTransactionId: row.ledgerTransactionId,
    reviewReason: row.reviewReason,
    failureReason: row.failureReason,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    processedAt: row.processedAt ? row.processedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    ...(row._count ? { lineCount: row._count.lines } : {}),
    ...(row.lines
      ? {
          lines: row.lines.map((line) => ({
            id: line.id,
            orderId: line.orderId,
            ...(line.order ? { orderNumber: line.order.orderNumber } : {}),
            captureLedgerTransactionId: line.captureLedgerTransactionId,
            grossMinor: minorUnitsToSafeNumber(line.grossMinor),
            commissionMinor: minorUnitsToSafeNumber(line.commissionMinor),
            netPayableMinor: minorUnitsToSafeNumber(line.netPayableMinor),
            createdAt: line.createdAt.toISOString(),
          })),
        }
      : {}),
  };
}

function safeBankAccount(bank: {
  id: string;
  bankName: string;
  accountNumberLast4: string;
  verifiedAccountName: string | null;
  isDefault: boolean;
  status: string;
  createdAt: Date;
}) {
  return {
    id: bank.id,
    bankName: bank.bankName,
    accountNumber: `****${bank.accountNumberLast4}`,
    accountName: bank.verifiedAccountName,
    isDefault: bank.isDefault,
    status: bank.status,
    createdAt: bank.createdAt.toISOString(),
  };
}

export class SettlementsService {
  async verifyRestaurantStaffAccess(
    userId: string,
    userRole: string,
    restaurantId: string,
    allowedRoles?: Array<"RESTAURANT_OWNER" | "RESTAURANT_STAFF">,
  ) {
    if (userRole === "ADMIN") return;
    if (userRole !== "RESTAURANT_STAFF") {
      throw new ForbiddenError("Restaurant staff access required");
    }
    const membership = await prisma.restaurantStaffMembership.findFirst({
      where: {
        userId,
        restaurantId,
        status: "ACTIVE",
        ...(allowedRoles ? { role: { in: allowedRoles } } : {}),
      },
      select: { id: true },
    });
    if (!membership) {
      throw new ForbiddenError("You do not have permission for this restaurant");
    }
  }

  async listRestaurantBankAccounts(userId: string, userRole: string, restaurantId: string) {
    await this.verifyRestaurantStaffAccess(userId, userRole, restaurantId);
    const rows = await prisma.bankAccount.findMany({
      where: { ownerType: "RESTAURANT", ownerId: restaurantId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(safeBankAccount);
  }

  async addRestaurantBankAccount(
    userId: string,
    userRole: string,
    restaurantId: string,
    input: { bankCode: string; accountNumber: string; idempotencyKey: string },
  ) {
    await this.verifyRestaurantStaffAccess(userId, userRole, restaurantId, ["RESTAURANT_OWNER"]);
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, name: true },
    });
    if (!restaurant) throw new NotFoundError("Restaurant not found");

    const key = `RESTAURANT:${restaurantId}:${input.idempotencyKey}`;
    const prior = await prisma.bankAccount.findUnique({ where: { idempotencyKey: key } });
    if (prior) return safeBankAccount(prior);

    const banks = await paystackService.listNigerianBanks();
    const bank = banks.find((item) => item.code === input.bankCode);
    if (!bank) throw new BadRequestError("Select a valid Nigerian bank");

    const resolved = await paystackService.resolveBankAccount(input.accountNumber, input.bankCode);
    const hasExistingDefault = await prisma.bankAccount.count({
      where: { ownerType: "RESTAURANT", ownerId: restaurantId, isDefault: true, status: "VERIFIED" },
    });

    const account = await prisma.bankAccount.create({
      data: {
        idempotencyKey: key,
        ownerType: "RESTAURANT",
        ownerId: restaurantId,
        bankName: bank.name,
        bankCode: input.bankCode,
        accountNumberCiphertext: encryptSensitiveValue(input.accountNumber),
        accountNumberLast4: input.accountNumber.slice(-4),
        verifiedAccountName: resolved.accountName,
        isDefault: hasExistingDefault === 0,
      },
    });

    const recipient = await paystackService.createTransferRecipient({
      name: resolved.accountName,
      accountNumber: input.accountNumber,
      bankCode: input.bankCode,
    });

    const verified = await prisma.bankAccount.update({
      where: { id: account.id },
      data: {
        paystackRecipientCiphertext: encryptSensitiveValue(recipient.recipientCode),
        status: "VERIFIED",
        verifiedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: "CREATE",
        entityType: "RestaurantBankAccount",
        entityId: verified.id,
        after: {
          restaurantId,
          bankCode: verified.bankCode,
          accountNumberLast4: verified.accountNumberLast4,
          status: verified.status,
        },
      },
    });

    return safeBankAccount(verified);
  }

  /**
   * Generate weekly settlement statements for eligible delivered orders
   * that have cleared the 7-calendar-day reconciliation hold.
   * Never automatically triggers payouts.
   */
  async generateWeeklySettlements(
    actorUserId: string,
    dto: GenerateWeeklySettlementsRequestDto,
    idempotencyKey: string,
    now: Date = new Date(),
  ) {
    const periodStart = parseIsoDateUtc(dto.periodStart);
    const periodEnd = parseIsoDateUtc(dto.periodEnd);
    if (periodEnd < periodStart) {
      throw new BadRequestError("periodEnd must be on or after periodStart");
    }

    const periodEndLimit = endOfUtcDay(periodEnd);
    const holdCutoff = new Date(now.getTime() - RECONCILIATION_HOLD_DAYS * MS_PER_DAY);
    if (periodEndLimit > holdCutoff) {
      throw new BadRequestError(
        `Settlement period end must be at least ${RECONCILIATION_HOLD_DAYS} calendar days in the past to satisfy the reconciliation hold`,
      );
    }

    const restaurants = await prisma.restaurant.findMany({
      where: dto.restaurantId ? { id: dto.restaurantId } : { status: "ACTIVE" },
      select: { id: true, name: true },
    });
    if (dto.restaurantId && restaurants.length === 0) {
      throw new NotFoundError("Restaurant not found");
    }

    const created: SettlementResponseDto[] = [];
    let skippedCount = 0;

    for (const restaurant of restaurants) {
      const settlementKey = `settlement:${restaurant.id}:${dto.periodStart}:${dto.periodEnd}`;

      const result = await prisma.$transaction(
        async (tx) => {
          const existing = await tx.restaurantSettlement.findFirst({
            where: {
              OR: [
                { idempotencyKey: settlementKey },
                {
                  restaurantId: restaurant.id,
                  periodStart,
                  periodEnd,
                  status: { not: "REJECTED" },
                },
              ],
            },
            include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
          });

          if (existing) {
            return { created: false as const, settlement: existing };
          }

          // Eligible orders: DELIVERED, SUCCESS payment, delivered <= periodEndLimit & <= holdCutoff,
          // no active/completed provider or wallet refunds, and not already allocated to a non-rejected/non-reversed settlement.
          const candidateOrders = await tx.order.findMany({
            where: {
              restaurantId: restaurant.id,
              status: "DELIVERED",
              payment: { is: { status: "SUCCESS" } },
              refunds: {
                none: { status: { in: ["REFUND_PENDING", "PROCESSING", "REFUNDED"] } },
              },
              walletRefunds: {
                none: { status: { in: ["PENDING_APPROVAL", "APPROVED", "CREDITED"] } },
              },
              settlementLines: {
                none: {
                  settlement: {
                    status: { notIn: ["REJECTED", "REVERSED"] },
                  },
                },
              },
            },
            include: {
              payment: { select: { id: true } },
              delivery: { select: { deliveredAt: true } },
            },
            orderBy: { createdAt: "asc" },
          });

          const eligibleLines: Array<{
            orderId: string;
            captureLedgerTransactionId: string;
            grossMinor: bigint;
            commissionMinor: bigint;
            netPayableMinor: bigint;
          }> = [];

          for (const order of candidateOrders) {
            const reconciledAt = order.delivery?.deliveredAt ?? order.updatedAt;
            if (reconciledAt < periodStart || reconciledAt > periodEndLimit || reconciledAt > holdCutoff) {
              continue;
            }
            if (!order.payment) continue;

            const captureTx = await tx.ledgerTransaction.findUnique({
              where: { idempotencyKey: `order-payment:${order.payment.id}:capture` },
              select: { id: true, status: true },
            });
            if (!captureTx || captureTx.status !== "POSTED") {
              continue;
            }

            const grossMinor = toMinorUnits(order.subtotal);
            const commissionMinor = toMinorUnits(order.restaurantCommission);
            const netPayableMinor = grossMinor - commissionMinor;
            if (netPayableMinor <= 0n) continue;

            eligibleLines.push({
              orderId: order.id,
              captureLedgerTransactionId: captureTx.id,
              grossMinor,
              commissionMinor,
              netPayableMinor,
            });
          }

          if (eligibleLines.length === 0) {
            return { created: false as const, settlement: null };
          }

          const grossMinor = eligibleLines.reduce((sum, l) => sum + l.grossMinor, 0n);
          const commissionMinor = eligibleLines.reduce((sum, l) => sum + l.commissionMinor, 0n);
          const netPayableMinor = eligibleLines.reduce((sum, l) => sum + l.netPayableMinor, 0n);

          const settlement = await tx.restaurantSettlement.create({
            data: {
              restaurantId: restaurant.id,
              periodStart,
              periodEnd,
              grossMinor,
              commissionMinor,
              adjustmentMinor: 0n,
              netPayableMinor,
              currency: "NGN",
              status: "PENDING_REVIEW",
              idempotencyKey: settlementKey,
              lines: {
                createMany: {
                  data: eligibleLines,
                },
              },
            },
            include: {
              restaurant: { select: { name: true } },
              _count: { select: { lines: true } },
            },
          });

          await tx.auditLog.create({
            data: {
              actorUserId,
              action: "CREATE",
              entityType: "RestaurantSettlement",
              entityId: settlement.id,
              after: {
                restaurantId: restaurant.id,
                periodStart: dto.periodStart,
                periodEnd: dto.periodEnd,
                grossMinor: grossMinor.toString(),
                commissionMinor: commissionMinor.toString(),
                netPayableMinor: netPayableMinor.toString(),
                lineCount: eligibleLines.length,
                status: "PENDING_REVIEW",
              },
              metadata: { requestIdempotencyKey: idempotencyKey },
            },
          });

          return { created: true as const, settlement };
        },
        { isolationLevel: "Serializable" },
      );

      if (result.created && result.settlement) {
        created.push(serializeSettlement(result.settlement));
      } else {
        skippedCount += 1;
      }
    }

    return {
      createdCount: created.length,
      skippedCount,
      settlements: created,
    };
  }

  async listSettlements(query: ListSettlementsQueryDto) {
    const where: Prisma.RestaurantSettlementWhereInput = {
      ...(query.restaurantId ? { restaurantId: query.restaurantId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [items, total] = await Promise.all([
      prisma.restaurantSettlement.findMany({
        where,
        include: {
          restaurant: { select: { name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
        skip,
        take: query.limit,
      }),
      prisma.restaurantSettlement.count({ where }),
    ]);

    return {
      items: items.map(serializeSettlement),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  async getSettlementById(settlementId: string, restaurantIdScope?: string) {
    const settlement = await prisma.restaurantSettlement.findUnique({
      where: { id: settlementId },
      include: {
        restaurant: { select: { name: true } },
        lines: {
          include: { order: { select: { orderNumber: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!settlement) throw new NotFoundError("Settlement statement not found");
    if (restaurantIdScope && settlement.restaurantId !== restaurantIdScope) {
      throw new ForbiddenError("Settlement does not belong to this restaurant");
    }

    return serializeSettlement(settlement);
  }

  async approveSettlement(actorUserId: string, settlementId: string, reason: string) {
    return prisma.$transaction(
      async (tx) => {
        const settlement = await tx.restaurantSettlement.findUnique({
          where: { id: settlementId },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });
        if (!settlement) throw new NotFoundError("Settlement statement not found");
        if (settlement.status === "APPROVED") return serializeSettlement(settlement);
        if (settlement.status !== "PENDING_REVIEW" && settlement.status !== "DRAFT") {
          throw new ConflictError(
            `Settlement in status ${settlement.status} cannot be approved`,
          );
        }

        const updated = await tx.restaurantSettlement.update({
          where: { id: settlementId },
          data: {
            status: "APPROVED",
            reviewReason: reason,
            reviewedByUserId: actorUserId,
            reviewedAt: new Date(),
          },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "APPROVE",
            entityType: "RestaurantSettlement",
            entityId: settlementId,
            before: { status: settlement.status },
            after: { status: "APPROVED", reviewReason: reason },
          },
        });

        return serializeSettlement(updated);
      },
      { isolationLevel: "Serializable" },
    );
  }

  async rejectSettlement(actorUserId: string, settlementId: string, reason: string) {
    return prisma.$transaction(
      async (tx) => {
        const settlement = await tx.restaurantSettlement.findUnique({
          where: { id: settlementId },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });
        if (!settlement) throw new NotFoundError("Settlement statement not found");
        if (settlement.status === "REJECTED") return serializeSettlement(settlement);
        if (settlement.status !== "PENDING_REVIEW" && settlement.status !== "DRAFT" && settlement.status !== "APPROVED") {
          throw new ConflictError(
            `Settlement in status ${settlement.status} cannot be rejected`,
          );
        }

        const updated = await tx.restaurantSettlement.update({
          where: { id: settlementId },
          data: {
            status: "REJECTED",
            reviewReason: reason,
            reviewedByUserId: actorUserId,
            reviewedAt: new Date(),
          },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "REJECT",
            entityType: "RestaurantSettlement",
            entityId: settlementId,
            before: { status: settlement.status },
            after: { status: "REJECTED", reviewReason: reason },
          },
        });

        return serializeSettlement(updated);
      },
      { isolationLevel: "Serializable" },
    );
  }

  /**
   * Manual admin-triggered payout for an APPROVED (or FAILED retry) settlement.
   * Automated restaurant transfers remain disabled.
   */
  async initiateManualPayout(
    actorUserId: string,
    settlementId: string,
    idempotencyKey: string,
    options?: { bankAccountId?: string | undefined; reason?: string | undefined },
  ) {
    const prepared = await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM restaurant_settlements WHERE id = ${settlementId}::uuid FOR UPDATE`;

        const settlement = await tx.restaurantSettlement.findUnique({
          where: { id: settlementId },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });
        if (!settlement) throw new NotFoundError("Settlement statement not found");

        if (settlement.status === "PROCESSING" || settlement.status === "SUCCESSFUL") {
          return { alreadyInitiated: true as const, settlement };
        }
        if (settlement.status !== "APPROVED" && settlement.status !== "FAILED") {
          throw new ConflictError(
            `Settlement must be APPROVED before payout initiation (current status: ${settlement.status})`,
          );
        }
        if (settlement.netPayableMinor <= 0n) {
          throw new BadRequestError("Settlement net payable amount must be positive");
        }

        const bankAccount = options?.bankAccountId
          ? await tx.bankAccount.findFirst({
              where: {
                id: options.bankAccountId,
                ownerType: "RESTAURANT",
                ownerId: settlement.restaurantId,
                status: "VERIFIED",
              },
            })
          : await tx.bankAccount.findFirst({
              where: {
                ownerType: "RESTAURANT",
                ownerId: settlement.restaurantId,
                status: "VERIFIED",
              },
              orderBy: [{ isDefault: "desc" }, { verifiedAt: "desc" }],
            });

        if (!bankAccount || !bankAccount.paystackRecipientCiphertext) {
          throw new BadRequestError(
            "Restaurant must have a verified bank account with a Paystack recipient before payout",
          );
        }

        const payoutReference = `chovia_stl_${settlement.id.slice(0, 8)}_${randomUUID().slice(0, 8)}`;
        const ledgerTx = await ledgerService.post(
          {
            idempotencyKey: `settlement-payout:${settlement.id}:${payoutReference}`,
            externalReference: payoutReference,
            currency: settlement.currency,
            description: `Reserve restaurant settlement payout ${payoutReference}`,
            metadata: {
              settlementId: settlement.id,
              restaurantId: settlement.restaurantId,
              actorUserId,
              reason: options?.reason ?? "Manual admin settlement payout",
            },
            entries: [
              {
                ownerType: "RESTAURANT",
                ownerId: settlement.restaurantId,
                category: "RESTAURANT_SETTLEMENT_PAYABLE",
                normalSide: "CREDIT",
                side: "DEBIT",
                amountMinor: settlement.netPayableMinor,
              },
              {
                ownerType: "PLATFORM",
                category: "PAYOUT_CLEARING",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor: settlement.netPayableMinor,
              },
            ],
          },
          tx,
        );

        const updated = await tx.restaurantSettlement.update({
          where: { id: settlement.id },
          data: {
            status: "PROCESSING",
            payoutReference,
            bankAccountId: bankAccount.id,
            ledgerTransactionId: ledgerTx.id,
            failureReason: null,
            processedAt: new Date(),
          },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "UPDATE",
            entityType: "RestaurantSettlement",
            entityId: settlement.id,
            before: { status: settlement.status },
            after: {
              status: "PROCESSING",
              payoutReference,
              bankAccountId: bankAccount.id,
              ledgerTransactionId: ledgerTx.id,
            },
            metadata: { idempotencyKey, reason: options?.reason ?? null },
          },
        });

        return {
          alreadyInitiated: false as const,
          settlement: updated,
          recipientCode: decryptSensitiveValue(bankAccount.paystackRecipientCiphertext),
          payoutReference,
          amountMinor: settlement.netPayableMinor,
        };
      },
      { isolationLevel: "Serializable" },
    );

    if (prepared.alreadyInitiated) {
      return serializeSettlement(prepared.settlement);
    }

    try {
      const transfer = await paystackService.initiateTransfer({
        amountMinor: minorUnitsToSafeNumber(prepared.amountMinor),
        recipientCode: prepared.recipientCode,
        reference: prepared.payoutReference,
        reason: options?.reason ?? `CHOVIA weekly settlement ${prepared.settlement.id}`,
      });

      const isImmediateSuccess = transfer.status.toLowerCase() === "success";
      const updated = await prisma.restaurantSettlement.update({
        where: { id: settlementId },
        data: {
          providerTransferCode: transfer.transferCode,
          ...(isImmediateSuccess
            ? { status: "SUCCESSFUL", completedAt: new Date() }
            : {}),
        },
        include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
      });

      return serializeSettlement(updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Transfer provider error";
      const isTimeoutOrUncertain = /timeout|timed out|abort|ECONNRESET|ETIMEDOUT/i.test(message);
      if (isTimeoutOrUncertain) {
        // Leave in PROCESSING so webhook or admin reconciliation resolves it safely without duplicate transfer.
        return serializeSettlement(prepared.settlement);
      }

      // Definitive provider rejection: compensate ledger and mark FAILED.
      const failed = await this.failOrReverseSettlementWithCompensation({
        settlementId,
        targetStatus: "FAILED",
        reason: message,
        actorUserId,
        compensationKey: `settlement-payout-fail:${prepared.payoutReference}`,
      });
      return serializeSettlement(failed);
    }
  }

  async failOrReverseSettlementWithCompensation(input: {
    settlementId: string;
    targetStatus: "FAILED" | "REVERSED";
    reason: string;
    actorUserId?: string;
    compensationKey: string;
  }) {
    return prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM restaurant_settlements WHERE id = ${input.settlementId}::uuid FOR UPDATE`;

        const settlement = await tx.restaurantSettlement.findUnique({
          where: { id: input.settlementId },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });
        if (!settlement) throw new NotFoundError("Settlement statement not found");

        if (settlement.status === input.targetStatus) {
          return settlement;
        }
        if (settlement.status === "SUCCESSFUL" && input.targetStatus === "FAILED") {
          return settlement;
        }

        await ledgerService.post(
          {
            idempotencyKey: input.compensationKey,
            ...(settlement.payoutReference ? { externalReference: settlement.payoutReference } : {}),
            currency: settlement.currency,
            description: `Compensate ${input.targetStatus.toLowerCase()} settlement payout ${settlement.payoutReference ?? settlement.id}`,
            metadata: { settlementId: settlement.id, reason: input.reason },
            entries: [
              {
                ownerType: "PLATFORM",
                category: "PAYOUT_CLEARING",
                normalSide: "CREDIT",
                side: "DEBIT",
                amountMinor: settlement.netPayableMinor,
              },
              {
                ownerType: "RESTAURANT",
                ownerId: settlement.restaurantId,
                category: "RESTAURANT_SETTLEMENT_PAYABLE",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor: settlement.netPayableMinor,
              },
            ],
          },
          tx,
        );

        const updated = await tx.restaurantSettlement.update({
          where: { id: settlement.id },
          data: {
            status: input.targetStatus,
            failureReason: input.reason,
          },
          include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
        });

        await tx.auditLog.create({
          data: {
            ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
            action: "UPDATE",
            entityType: "RestaurantSettlement",
            entityId: settlement.id,
            before: { status: settlement.status },
            after: { status: input.targetStatus, failureReason: input.reason },
          },
        });

        return updated;
      },
      { isolationLevel: "Serializable" },
    );
  }

  async reconcileSettlement(actorUserId: string, settlementId: string, reason: string) {
    const settlement = await prisma.restaurantSettlement.findUnique({
      where: { id: settlementId },
      include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
    });
    if (!settlement) throw new NotFoundError("Settlement statement not found");
    if (!settlement.payoutReference) {
      throw new BadRequestError("Settlement has no payout reference to reconcile");
    }
    if (settlement.status === "SUCCESSFUL" || settlement.status === "FAILED" || settlement.status === "REVERSED") {
      return serializeSettlement(settlement);
    }

    const verification = await paystackService.verifyTransfer(settlement.payoutReference);
    const normalized = verification.status.toLowerCase();
    if (normalized === "success") {
      const updated = await prisma.restaurantSettlement.update({
        where: { id: settlement.id },
        data: {
          status: "SUCCESSFUL",
          providerTransferCode: verification.transferCode ?? settlement.providerTransferCode,
          completedAt: new Date(),
        },
        include: { restaurant: { select: { name: true } }, _count: { select: { lines: true } } },
      });
      await prisma.auditLog.create({
        data: {
          actorUserId,
          action: "UPDATE",
          entityType: "RestaurantSettlement",
          entityId: settlement.id,
          before: { status: settlement.status },
          after: { status: "SUCCESSFUL", reason },
        },
      });
      return serializeSettlement(updated);
    }

    if (normalized === "failed" || normalized === "reversed") {
      const targetStatus = normalized === "reversed" ? "REVERSED" : "FAILED";
      const updated = await this.failOrReverseSettlementWithCompensation({
        settlementId: settlement.id,
        targetStatus,
        reason,
        actorUserId,
        compensationKey: `settlement-reconcile:${settlement.payoutReference}:${targetStatus}`,
      });
      return serializeSettlement(updated);
    }

    return serializeSettlement(settlement);
  }
}

export const settlementsService = new SettlementsService();
