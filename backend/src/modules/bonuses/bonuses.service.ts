import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { minorUnitsToSafeNumber } from "../../utils/money.js";
import { ledgerService } from "../ledger/ledger.service.js";
import type { BonusGrantResponseDto, IssueBonusRequestDto } from "./dto/bonus.dto.js";

function serializeBonusTransaction(tx: {
  id: string;
  bonusGrantId: string;
  orderId: string | null;
  type: string;
  amountMinor: bigint;
  ledgerTransactionId: string | null;
  reason: string | null;
  createdAt: Date;
}) {
  return {
    id: tx.id,
    bonusGrantId: tx.bonusGrantId,
    orderId: tx.orderId,
    type: tx.type,
    amountMinor: minorUnitsToSafeNumber(tx.amountMinor),
    ledgerTransactionId: tx.ledgerTransactionId,
    reason: tx.reason,
    createdAt: tx.createdAt.toISOString(),
  };
}

function serializeBonusGrant(row: {
  id: string;
  customerUserId: string;
  amountMinor: bigint;
  remainingMinor: bigint;
  currency: string;
  reason: string;
  fundingClassification: string;
  grantReference: string;
  status: string;
  expiresAt: Date;
  issuedByUserId: string;
  issueLedgerTransactionId: string | null;
  createdAt: Date;
  customerUser?: { name: string } | null;
  transactions?: Array<{
    id: string;
    bonusGrantId: string;
    orderId: string | null;
    type: string;
    amountMinor: bigint;
    ledgerTransactionId: string | null;
    reason: string | null;
    createdAt: Date;
  }>;
}): BonusGrantResponseDto {
  return {
    id: row.id,
    customerUserId: row.customerUserId,
    ...(row.customerUser ? { customerName: row.customerUser.name } : {}),
    amountMinor: minorUnitsToSafeNumber(row.amountMinor),
    remainingMinor: minorUnitsToSafeNumber(row.remainingMinor),
    currency: row.currency,
    reason: row.reason,
    fundingClassification: row.fundingClassification,
    grantReference: row.grantReference,
    status: row.status,
    expiresAt: row.expiresAt.toISOString(),
    issuedByUserId: row.issuedByUserId,
    issueLedgerTransactionId: row.issueLedgerTransactionId,
    createdAt: row.createdAt.toISOString(),
    ...(row.transactions
      ? { transactions: row.transactions.map(serializeBonusTransaction) }
      : {}),
  };
}

export class BonusesService {
  async issueBonus(
    actorUserId: string,
    dto: IssueBonusRequestDto,
    idempotencyKey: string,
  ): Promise<BonusGrantResponseDto> {
    const expiresAt = new Date(dto.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      throw new BadRequestError("Bonus expiry date must be in the future");
    }

    const scopedKey = `bonus-issue:${actorUserId}:${idempotencyKey}`;

    return prisma.$transaction(
      async (tx) => {
        const existingByKey = await tx.bonusGrant.findUnique({
          where: { idempotencyKey: scopedKey },
          include: { customerUser: { select: { name: true } }, transactions: true },
        });
        if (existingByKey) {
          if (
            existingByKey.customerUserId !== dto.customerUserId ||
            Number(existingByKey.amountMinor) !== dto.amountMinor ||
            existingByKey.grantReference !== dto.grantReference
          ) {
            throw new ConflictError("Idempotency key already used for a different bonus grant");
          }
          return serializeBonusGrant(existingByKey);
        }

        const existingByRef = await tx.bonusGrant.findUnique({
          where: { grantReference: dto.grantReference },
          select: { id: true },
        });
        if (existingByRef) {
          throw new ConflictError(`Duplicate grantReference: ${dto.grantReference}`);
        }

        const customer = await tx.customerProfile.findUnique({
          where: { userId: dto.customerUserId },
          include: { user: { select: { name: true, status: true } } },
        });
        if (!customer) {
          throw new NotFoundError("Customer profile not found");
        }

        const amountMinor = BigInt(dto.amountMinor);
        const ledgerTx = await ledgerService.post(
          {
            idempotencyKey: `bonus-grant:${dto.grantReference}`,
            externalReference: dto.grantReference,
            currency: "NGN",
            description: `Issue non-withdrawable bonus (${dto.grantReference})`,
            metadata: {
              customerUserId: dto.customerUserId,
              grantReference: dto.grantReference,
              fundingClassification: dto.fundingClassification,
              issuedByUserId: actorUserId,
            },
            entries: [
              {
                ownerType: "PLATFORM",
                category: "CUSTOMER_PROMO",
                normalSide: "DEBIT",
                side: "DEBIT",
                amountMinor,
              },
              {
                ownerType: "CUSTOMER",
                ownerId: dto.customerUserId,
                category: "CUSTOMER_BONUS",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor,
              },
            ],
          },
          tx,
        );

        const grant = await tx.bonusGrant.create({
          data: {
            customerUserId: dto.customerUserId,
            amountMinor,
            remainingMinor: amountMinor,
            currency: "NGN",
            reason: dto.reason,
            fundingClassification: dto.fundingClassification,
            grantReference: dto.grantReference,
            idempotencyKey: scopedKey,
            issuedByUserId: actorUserId,
            status: "ACTIVE",
            expiresAt,
            issueLedgerTransactionId: ledgerTx.id,
            transactions: {
              create: {
                type: "ISSUED",
                amountMinor,
                idempotencyKey: `bonus-tx:issue:${dto.grantReference}`,
                ledgerTransactionId: ledgerTx.id,
                actorUserId,
                reason: dto.reason,
              },
            },
          },
          include: {
            customerUser: { select: { name: true } },
            transactions: true,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "CREATE",
            entityType: "BonusGrant",
            entityId: grant.id,
            after: {
              customerUserId: dto.customerUserId,
              amountMinor: amountMinor.toString(),
              grantReference: dto.grantReference,
              fundingClassification: dto.fundingClassification,
              expiresAt: expiresAt.toISOString(),
            },
          },
        });

        return serializeBonusGrant(grant);
      },
      { isolationLevel: "Serializable" },
    );
  }

  /**
   * Redeem available non-expired bonus grants (FIFO by earliest expiry) against an order.
   * Called inside checkout transaction. Returns actual redeemed minor units.
   */
  async redeemForOrder(
    tx: Prisma.TransactionClient,
    input: {
      customerUserId: string;
      orderId: string;
      requestedMinor: bigint;
    },
  ): Promise<bigint> {
    if (input.requestedMinor <= 0n) return 0n;
    const now = new Date();

    if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
      await tx.$queryRaw`SELECT id FROM bonus_grants WHERE "customerUserId" = ${input.customerUserId}::uuid AND status = 'ACTIVE' FOR UPDATE`;
    }

    const grants = await tx.bonusGrant.findMany({
      where: {
        customerUserId: input.customerUserId,
        status: "ACTIVE",
        remainingMinor: { gt: 0n },
        expiresAt: { gt: now },
      },
      orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
    });

    const totalAvailable = grants.reduce((sum, g) => sum + g.remainingMinor, 0n);
    if (totalAvailable < input.requestedMinor) {
      throw new BadRequestError(
        `Requested bonus amount (${input.requestedMinor} kobo) exceeds available non-expired bonus balance (${totalAvailable} kobo)`,
      );
    }

    let remainingToDeduct = input.requestedMinor;
    for (const grant of grants) {
      if (remainingToDeduct <= 0n) break;
      const deduct = grant.remainingMinor >= remainingToDeduct ? remainingToDeduct : grant.remainingMinor;
      const nextRemaining = grant.remainingMinor - deduct;

      await tx.bonusGrant.update({
        where: { id: grant.id },
        data: {
          remainingMinor: nextRemaining,
          status: nextRemaining === 0n ? "EXHAUSTED" : "ACTIVE",
        },
      });

      await tx.bonusTransaction.create({
        data: {
          bonusGrantId: grant.id,
          orderId: input.orderId,
          type: "REDEEMED",
          amountMinor: deduct,
          idempotencyKey: `bonus-tx:redeem:${input.orderId}:${grant.id}`,
          actorUserId: input.customerUserId,
          reason: `Applied to order ${input.orderId}`,
        },
      });

      remainingToDeduct -= deduct;
    }

    return input.requestedMinor;
  }

  /**
   * Release/restore bonus grants redeemed on an order that is subsequently cancelled or rejected.
   * If payment was already captured (ledger debited CUSTOMER_BONUS), posts a compensating ledger credit.
   */
  async releaseOrderBonus(
    tx: Prisma.TransactionClient,
    input: {
      orderId: string;
      customerUserId: string;
      isPaid: boolean;
      actorUserId: string;
      reason: string;
    },
  ): Promise<void> {
    const redemptions = await tx.bonusTransaction.findMany({
      where: { orderId: input.orderId, type: "REDEEMED" },
      include: { bonusGrant: true },
    });
    if (redemptions.length === 0) return;

    const now = new Date();
    for (const r of redemptions) {
      const releaseKey = `bonus-tx:release:${input.orderId}:${r.bonusGrantId}`;
      const already = await tx.bonusTransaction.findUnique({
        where: { idempotencyKey: releaseKey },
        select: { id: true },
      });
      if (already) continue;

      let ledgerTxId: string | null = null;
      if (input.isPaid) {
        const ledgerTx = await ledgerService.post(
          {
            idempotencyKey: `bonus-order-release:${input.orderId}:${r.bonusGrantId}`,
            externalReference: input.orderId,
            currency: r.bonusGrant.currency,
            description: `Restore bonus for cancelled paid order ${input.orderId}`,
            metadata: { orderId: input.orderId, bonusGrantId: r.bonusGrantId, reason: input.reason },
            entries: [
              {
                ownerType: "PLATFORM",
                category: "CUSTOMER_PROMO",
                normalSide: "DEBIT",
                side: "DEBIT",
                amountMinor: r.amountMinor,
              },
              {
                ownerType: "CUSTOMER",
                ownerId: input.customerUserId,
                category: "CUSTOMER_BONUS",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor: r.amountMinor,
              },
            ],
          },
          tx,
        );
        ledgerTxId = ledgerTx.id;
      }

      const isStillValid = r.bonusGrant.expiresAt > now && r.bonusGrant.status !== "REVERSED";
      if (isStillValid) {
        await tx.bonusGrant.update({
          where: { id: r.bonusGrantId },
          data: {
            remainingMinor: { increment: r.amountMinor },
            status: "ACTIVE",
          },
        });
      }

      await tx.bonusTransaction.create({
        data: {
          bonusGrantId: r.bonusGrantId,
          orderId: input.orderId,
          type: "REVERSED",
          amountMinor: r.amountMinor,
          idempotencyKey: releaseKey,
          ...(ledgerTxId ? { ledgerTransactionId: ledgerTxId } : {}),
          actorUserId: input.actorUserId,
          reason: input.reason,
        },
      });
    }
  }

  async reverseBonus(actorUserId: string, bonusGrantId: string, reason: string) {
    return prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM bonus_grants WHERE id = ${bonusGrantId}::uuid FOR UPDATE`;

        const grant = await tx.bonusGrant.findUnique({
          where: { id: bonusGrantId },
          include: { customerUser: { select: { name: true } }, transactions: true },
        });
        if (!grant) throw new NotFoundError("Bonus grant not found");
        if (grant.status === "REVERSED") return serializeBonusGrant(grant);
        if (grant.status !== "ACTIVE" || grant.remainingMinor <= 0n) {
          throw new ConflictError(
            `Bonus grant in status ${grant.status} with remaining ${grant.remainingMinor} cannot be reversed`,
          );
        }

        const reverseMinor = grant.remainingMinor;
        const ledgerTx = await ledgerService.post(
          {
            idempotencyKey: `bonus-reverse:${grant.id}`,
            externalReference: grant.grantReference,
            currency: grant.currency,
            description: `Reverse unused bonus grant ${grant.grantReference}`,
            metadata: { bonusGrantId: grant.id, actorUserId, reason },
            entries: [
              {
                ownerType: "CUSTOMER",
                ownerId: grant.customerUserId,
                category: "CUSTOMER_BONUS",
                normalSide: "CREDIT",
                side: "DEBIT",
                amountMinor: reverseMinor,
              },
              {
                ownerType: "PLATFORM",
                category: "CUSTOMER_PROMO",
                normalSide: "DEBIT",
                side: "CREDIT",
                amountMinor: reverseMinor,
              },
            ],
          },
          tx,
        );

        const updated = await tx.bonusGrant.update({
          where: { id: grant.id },
          data: {
            remainingMinor: 0n,
            status: "REVERSED",
            transactions: {
              create: {
                type: "REVERSED",
                amountMinor: reverseMinor,
                idempotencyKey: `bonus-tx:reverse:${grant.id}`,
                ledgerTransactionId: ledgerTx.id,
                actorUserId,
                reason,
              },
            },
          },
          include: { customerUser: { select: { name: true } }, transactions: true },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: "UPDATE",
            entityType: "BonusGrant",
            entityId: grant.id,
            before: { status: grant.status, remainingMinor: grant.remainingMinor.toString() },
            after: { status: "REVERSED", remainingMinor: "0", reason },
          },
        });

        return serializeBonusGrant(updated);
      },
      { isolationLevel: "Serializable" },
    );
  }

  /**
   * Idempotent expiry sweep (invoked by BullMQ background job or admin trigger).
   */
  async expireDueBonuses(now: Date = new Date()): Promise<{ expiredCount: number; expiredMinor: number }> {
    const dueGrants = await prisma.bonusGrant.findMany({
      where: {
        status: "ACTIVE",
        expiresAt: { lte: now },
      },
      select: { id: true },
      take: 200,
    });

    let expiredCount = 0;
    let totalExpiredMinor = 0n;

    for (const row of dueGrants) {
      const outcome = await prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM bonus_grants WHERE id = ${row.id}::uuid FOR UPDATE`;
          const grant = await tx.bonusGrant.findUnique({ where: { id: row.id } });
          if (!grant || grant.status !== "ACTIVE" || grant.expiresAt > now) {
            return 0n;
          }

          if (grant.remainingMinor > 0n) {
            const expireMinor = grant.remainingMinor;
            const ledgerTx = await ledgerService.post(
              {
                idempotencyKey: `bonus-expire:${grant.id}`,
                externalReference: grant.grantReference,
                currency: grant.currency,
                description: `Expire unused bonus grant ${grant.grantReference}`,
                metadata: { bonusGrantId: grant.id },
                entries: [
                  {
                    ownerType: "CUSTOMER",
                    ownerId: grant.customerUserId,
                    category: "CUSTOMER_BONUS",
                    normalSide: "CREDIT",
                    side: "DEBIT",
                    amountMinor: expireMinor,
                  },
                  {
                    ownerType: "PLATFORM",
                    category: "CUSTOMER_PROMO",
                    normalSide: "DEBIT",
                    side: "CREDIT",
                    amountMinor: expireMinor,
                  },
                ],
              },
              tx,
            );

            await tx.bonusTransaction.create({
              data: {
                bonusGrantId: grant.id,
                type: "EXPIRED",
                amountMinor: expireMinor,
                idempotencyKey: `bonus-tx:expire:${grant.id}`,
                ledgerTransactionId: ledgerTx.id,
                reason: "Bonus expired",
              },
            });
          }

          await tx.bonusGrant.update({
            where: { id: grant.id },
            data: { status: "EXPIRED", remainingMinor: 0n },
          });

          return grant.remainingMinor;
        },
        { isolationLevel: "Serializable" },
      );

      if (outcome > 0n) {
        totalExpiredMinor += outcome;
      }
      expiredCount += 1;
    }

    return {
      expiredCount,
      expiredMinor: minorUnitsToSafeNumber(totalExpiredMinor),
    };
  }

  async getCustomerBonusSummary(customerUserId: string) {
    const now = new Date();
    const [ledgerBalance, activeGrants, recentTransactions] = await Promise.all([
      ledgerService.getBalance({
        ownerType: "CUSTOMER",
        ownerId: customerUserId,
        category: "CUSTOMER_BONUS",
      }),
      prisma.bonusGrant.findMany({
        where: {
          customerUserId,
          status: "ACTIVE",
          remainingMinor: { gt: 0n },
          expiresAt: { gt: now },
        },
        orderBy: { expiresAt: "asc" },
      }),
      prisma.bonusTransaction.findMany({
        where: { bonusGrant: { customerUserId } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
    ]);

    return {
      currency: "NGN",
      nonWithdrawableBalanceMinor: minorUnitsToSafeNumber(ledgerBalance.balanceMinor),
      activeGrants: activeGrants.map(serializeBonusGrant),
      recentTransactions: recentTransactions.map(serializeBonusTransaction),
    };
  }

  async listBonusesForAdmin(query: {
    customerUserId?: string | undefined;
    status?: string | undefined;
    page: number;
    limit: number;
  }) {
    const where: Prisma.BonusGrantWhereInput = {
      ...(query.customerUserId ? { customerUserId: query.customerUserId } : {}),
      ...(query.status ? { status: query.status as Prisma.EnumBonusGrantStatusFilter } : {}),
    };
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      prisma.bonusGrant.findMany({
        where,
        include: {
          customerUser: { select: { name: true } },
          transactions: { orderBy: { createdAt: "desc" }, take: 5 },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: query.limit,
      }),
      prisma.bonusGrant.count({ where }),
    ]);

    return {
      items: items.map(serializeBonusGrant),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }
}

export const bonusesService = new BonusesService();
