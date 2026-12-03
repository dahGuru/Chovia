import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import { BadRequestError, ConflictError, NotFoundError } from "../../common/errors/api-error.js";
import {
  calculateRestaurantCommission,
  INITIAL_RESTAURANT_COMMISSION_RATE_BPS,
} from "../../utils/money.js";

export class CommissionService {
  async getDefaultRateBps(client: Prisma.TransactionClient | typeof prisma = prisma) {
    const now = new Date();
    const row = await client.commissionConfig.findFirst({
      where: {
        type: "RESTAURANT",
        restaurantId: null,
        status: "ACTIVE",
        effectiveFrom: { lte: now },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
      },
      orderBy: { effectiveFrom: "desc" },
      select: { rateBps: true },
    });
    return row?.rateBps ?? INITIAL_RESTAURANT_COMMISSION_RATE_BPS;
  }

  async getRateBps(restaurantId: string, client: Prisma.TransactionClient | typeof prisma = prisma) {
    const now = new Date();
    const activeWindow = {
      status: "ACTIVE" as const,
      type: "RESTAURANT" as const,
      effectiveFrom: { lte: now },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
    };
    const override = await client.commissionConfig.findFirst({
      where: { ...activeWindow, restaurantId },
      orderBy: { effectiveFrom: "desc" },
      select: { rateBps: true },
    });
    if (override?.rateBps !== null && override?.rateBps !== undefined) return override.rateBps;

    return this.getDefaultRateBps(client);
  }

  async calculate(restaurantId: string, subtotalMinor: number) {
    const rateBps = await this.getRateBps(restaurantId);
    return { rateBps, commissionMinor: calculateRestaurantCommission(subtotalMinor, rateBps) };
  }

  async setRate(input: {
    actorUserId: string;
    restaurantId: string | null;
    rateBps: number;
    idempotencyKey: string;
  }) {
    if (!Number.isInteger(input.rateBps) || input.rateBps < 0 || input.rateBps > 10000)
      throw new BadRequestError("Commission rate must be an integer from 0 to 10000 basis points");
    if (input.restaurantId) {
      const exists = await prisma.restaurant.findUnique({
        where: { id: input.restaurantId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundError("Restaurant not found");
    }

    const idempotencyKey = `commission:${input.actorUserId}:${input.idempotencyKey}`;
    return prisma.$transaction(async (tx) => {
      const replay = await tx.commissionConfig.findUnique({ where: { idempotencyKey } });
      if (replay) {
        if (
          replay.rateBps !== input.rateBps ||
          replay.restaurantId !== input.restaurantId ||
          replay.type !== "RESTAURANT"
        )
          throw new ConflictError("This commission idempotency key was used for a different change");
        return this.serialize(replay);
      }

      const now = new Date();
      const scope = { type: "RESTAURANT" as const, restaurantId: input.restaurantId };
      const prior = await tx.commissionConfig.findFirst({
        where: { ...scope, status: "ACTIVE" },
        orderBy: { effectiveFrom: "desc" },
      });
      await tx.commissionConfig.updateMany({
        where: { ...scope, status: "ACTIVE", effectiveFrom: { lte: now } },
        data: { status: "INACTIVE", effectiveTo: now },
      });
      const created = await tx.commissionConfig.create({
        data: {
          ...scope,
          rateBps: input.rateBps,
          amount: (input.rateBps / 100).toFixed(2),
          effectiveFrom: now,
          status: "ACTIVE",
          idempotencyKey,
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: input.actorUserId,
          action: prior ? "UPDATE" : "CREATE",
          entityType: "RestaurantCommissionConfig",
          entityId: created.id,
          ...(prior ? { before: { rateBps: prior.rateBps } } : {}),
          after: { restaurantId: input.restaurantId, rateBps: input.rateBps },
          metadata: { idempotencyKey },
        },
      });
      return this.serialize(created);
    }, { isolationLevel: "Serializable" });
  }

  private serialize(row: {
    id: string;
    restaurantId: string | null;
    rateBps: number | null;
    effectiveFrom: Date;
    effectiveTo: Date | null;
    status: string;
  }) {
    return {
      id: row.id,
      restaurantId: row.restaurantId,
      rateBps: row.rateBps,
      effectiveFrom: row.effectiveFrom.toISOString(),
      effectiveTo: row.effectiveTo?.toISOString() ?? null,
      status: row.status,
    };
  }
}

export const commissionService = new CommissionService();
