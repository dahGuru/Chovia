import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { minorUnitsToSafeNumber } from "../../utils/money.js";
import type { CreateCouponRequestDto } from "./dto/coupon.dto.js";

function serializeCoupon(row: {
  id: string;
  code: string;
  name: string;
  discountType: string;
  discountValue: number;
  maxDiscountMinor: bigint | null;
  minOrderSubtotalMinor: bigint;
  fundingSource: string;
  maxTotalRedemptions: number | null;
  maxPerCustomer: number;
  isActive: boolean;
  startsAt: Date;
  expiresAt: Date;
  createdAt: Date;
}) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    discountType: row.discountType,
    discountValue: row.discountValue,
    maxDiscountMinor: row.maxDiscountMinor !== null ? minorUnitsToSafeNumber(row.maxDiscountMinor) : null,
    minOrderSubtotalMinor: minorUnitsToSafeNumber(row.minOrderSubtotalMinor),
    fundingSource: row.fundingSource,
    maxTotalRedemptions: row.maxTotalRedemptions,
    maxPerCustomer: row.maxPerCustomer,
    isActive: row.isActive,
    startsAt: row.startsAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeRestoration(row: {
  id: string;
  redemptionId: string;
  orderId: string;
  couponId: string;
  customerUserId: string;
  reason: string;
  triggerType: string;
  originalExpiresAt: Date;
  restoredExpiresAt: Date;
  createdAt: Date;
}) {
  return {
    id: row.id,
    redemptionId: row.redemptionId,
    orderId: row.orderId,
    couponId: row.couponId,
    customerUserId: row.customerUserId,
    reason: row.reason,
    triggerType: row.triggerType,
    originalExpiresAt: row.originalExpiresAt.toISOString(),
    restoredExpiresAt: row.restoredExpiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export class CouponsService {
  async createCoupon(actorUserId: string, dto: CreateCouponRequestDto) {
    const code = dto.code.trim().toUpperCase();
    const expiresAt = new Date(dto.expiresAt);
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    if (expiresAt <= startsAt) {
      throw new BadRequestError("Coupon expiresAt must be after startsAt");
    }
    if (dto.discountType === "PERCENTAGE_BPS" && dto.discountValue > 10000) {
      throw new BadRequestError("Percentage discount cannot exceed 10000 bps (100%)");
    }

    const existing = await prisma.coupon.findUnique({ where: { code }, select: { id: true } });
    if (existing) {
      throw new ConflictError(`Coupon code ${code} already exists`);
    }

    const created = await prisma.coupon.create({
      data: {
        code,
        name: dto.name,
        discountType: dto.discountType,
        discountValue: dto.discountValue,
        maxDiscountMinor:
          dto.maxDiscountMinor !== undefined && dto.maxDiscountMinor !== null
            ? BigInt(dto.maxDiscountMinor)
            : null,
        minOrderSubtotalMinor: BigInt(dto.minOrderSubtotalMinor),
        fundingSource: dto.fundingSource,
        maxTotalRedemptions: dto.maxTotalRedemptions ?? null,
        maxPerCustomer: dto.maxPerCustomer,
        startsAt,
        expiresAt,
        createdByUserId: actorUserId,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId,
        action: "CREATE",
        entityType: "Coupon",
        entityId: created.id,
        after: { code, discountType: dto.discountType, discountValue: dto.discountValue },
      },
    });

    return serializeCoupon(created);
  }

  async listCouponsForAdmin() {
    const rows = await prisma.coupon.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
    return rows.map(serializeCoupon);
  }

  async validateForCustomer(input: {
    couponCode: string;
    customerUserId: string;
    subtotalMinor: number;
  }) {
    const code = input.couponCode.trim().toUpperCase();
    const now = new Date();
    const subtotalBigInt = BigInt(input.subtotalMinor);

    const coupon = await prisma.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestError(`Coupon ${code} is invalid or inactive`);
    }
    if (coupon.startsAt > now || coupon.expiresAt <= now) {
      throw new BadRequestError(`Coupon ${code} is not currently valid or has expired`);
    }
    if (subtotalBigInt < coupon.minOrderSubtotalMinor) {
      throw new BadRequestError(
        `Order subtotal does not meet the minimum requirement for coupon ${code}`
      );
    }

    const activeStatuses = ["APPLIED", "CONSUMED"] as const;
    if (coupon.maxTotalRedemptions !== null) {
      const totalUsed = await prisma.couponRedemption.count({
        where: { couponId: coupon.id, status: { in: [...activeStatuses] } },
      });
      if (totalUsed >= coupon.maxTotalRedemptions) {
        throw new ConflictError(`Coupon ${code} has reached its maximum total redemptions`);
      }
    }

    const customerUsed = await prisma.couponRedemption.count({
      where: {
        couponId: coupon.id,
        customerUserId: input.customerUserId,
        status: { in: [...activeStatuses] },
      },
    });
    if (customerUsed >= coupon.maxPerCustomer) {
      throw new ConflictError(`You have already used coupon ${code} the maximum allowed times`);
    }

    let discountMinor =
      coupon.discountType === "FIXED_MINOR"
        ? BigInt(coupon.discountValue)
        : (subtotalBigInt * BigInt(coupon.discountValue)) / 10000n;

    if (coupon.maxDiscountMinor !== null && discountMinor > coupon.maxDiscountMinor) {
      discountMinor = coupon.maxDiscountMinor;
    }
    if (discountMinor > subtotalBigInt) {
      discountMinor = subtotalBigInt;
    }

    return {
      valid: true,
      code: coupon.code,
      name: coupon.name,
      discountType: coupon.discountType,
      discountMinor: minorUnitsToSafeNumber(discountMinor),
      fundingSource: coupon.fundingSource,
    };
  }

  async applyAtCheckout(
    tx: Prisma.TransactionClient,
    input: {
      couponCode: string;
      customerUserId: string;
      orderId: string;
      subtotalMinor: bigint;
    },
  ): Promise<{ couponId: string; discountMinor: bigint; fundingSource: "PLATFORM" | "RESTAURANT" }> {
    const code = input.couponCode.trim().toUpperCase();
    const now = new Date();

    if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
      await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`;
    }

    const coupon = await tx.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.isActive) {
      throw new BadRequestError(`Coupon ${code} is invalid or inactive`);
    }
    if (coupon.startsAt > now || coupon.expiresAt <= now) {
      throw new BadRequestError(`Coupon ${code} is not currently valid or has expired`);
    }
    if (input.subtotalMinor < coupon.minOrderSubtotalMinor) {
      throw new BadRequestError(
        `Order subtotal does not meet the minimum requirement for coupon ${code}`,
      );
    }

    const activeStatuses = ["APPLIED", "CONSUMED"] as const;
    if (coupon.maxTotalRedemptions !== null) {
      const totalUsed = await tx.couponRedemption.count({
        where: { couponId: coupon.id, status: { in: [...activeStatuses] } },
      });
      if (totalUsed >= coupon.maxTotalRedemptions) {
        throw new ConflictError(`Coupon ${code} has reached its maximum total redemptions`);
      }
    }

    const customerUsed = await tx.couponRedemption.count({
      where: {
        couponId: coupon.id,
        customerUserId: input.customerUserId,
        status: { in: [...activeStatuses] },
      },
    });
    if (customerUsed >= coupon.maxPerCustomer) {
      throw new ConflictError(`You have already used coupon ${code} the maximum allowed times`);
    }

    let discountMinor =
      coupon.discountType === "FIXED_MINOR"
        ? BigInt(coupon.discountValue)
        : (input.subtotalMinor * BigInt(coupon.discountValue)) / 10000n;

    if (coupon.maxDiscountMinor !== null && discountMinor > coupon.maxDiscountMinor) {
      discountMinor = coupon.maxDiscountMinor;
    }
    if (discountMinor > input.subtotalMinor) {
      discountMinor = input.subtotalMinor;
    }

    await tx.couponRedemption.create({
      data: {
        couponId: coupon.id,
        customerUserId: input.customerUserId,
        orderId: input.orderId,
        discountMinor,
        fundingSource: coupon.fundingSource,
        status: "APPLIED",
      },
    });

    return {
      couponId: coupon.id,
      discountMinor,
      fundingSource: coupon.fundingSource,
    };
  }

  /**
   * Restore an eligible coupon at most once after an approved refund or qualifying cancellation.
   * Preserves original expiry and never converts coupon value into wallet cash.
   */
  async restoreForOrder(
    input: {
      orderId: string;
      triggerType: "APPROVED_REFUND" | "QUALIFYING_CANCELLATION";
      reason: string;
      idempotencyKey: string;
      actorUserId?: string;
    },
    transactionClient?: Prisma.TransactionClient,
  ) {
    const run = async (tx: Prisma.TransactionClient) => {
      const existingByKey = await tx.couponRestoration.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existingByKey) {
        if (existingByKey.orderId !== input.orderId) {
          throw new ConflictError("Restoration idempotency key already used for another order");
        }
        return serializeRestoration(existingByKey);
      }

      const redemption = await tx.couponRedemption.findUnique({
        where: { orderId: input.orderId },
        include: {
          coupon: true,
          restoration: true,
          order: {
            include: {
              refunds: { select: { status: true } },
              walletRefunds: { select: { status: true } },
            },
          },
        },
      });
      if (!redemption) {
        throw new NotFoundError("No coupon redemption found for this order");
      }

      if (redemption.restoration || redemption.status === "RESTORED") {
        throw new ConflictError("Coupon redemption has already been restored");
      }

      if (input.triggerType === "APPROVED_REFUND") {
        const hasApprovedRefund =
          redemption.order.refunds.some((r) => r.status === "REFUNDED") ||
          redemption.order.walletRefunds.some((wr) => wr.status === "CREDITED");
        if (!hasApprovedRefund) {
          throw new ConflictError(
            "Coupon can only be restored after an approved and completed refund",
          );
        }
      } else if (
        redemption.order.status !== "CANCELLED" &&
        redemption.order.status !== "REJECTED"
      ) {
        throw new ConflictError(
          `Order in status ${redemption.order.status} is not a qualifying cancellation for coupon restoration`,
        );
      }

      const now = new Date();
      await tx.couponRedemption.update({
        where: { id: redemption.id },
        data: { status: "RESTORED", restoredAt: now },
      });

      const restoration = await tx.couponRestoration.create({
        data: {
          redemptionId: redemption.id,
          orderId: input.orderId,
          couponId: redemption.couponId,
          customerUserId: redemption.customerUserId,
          idempotencyKey: input.idempotencyKey,
          reason: input.reason,
          triggerType: input.triggerType,
          originalExpiresAt: redemption.coupon.expiresAt,
          restoredExpiresAt: redemption.coupon.expiresAt,
          ...(input.actorUserId ? { restoredByUserId: input.actorUserId } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
          action: "UPDATE",
          entityType: "CouponRestoration",
          entityId: restoration.id,
          after: {
            orderId: input.orderId,
            couponId: redemption.couponId,
            triggerType: input.triggerType,
            originalExpiresAt: redemption.coupon.expiresAt.toISOString(),
            restoredExpiresAt: redemption.coupon.expiresAt.toISOString(),
          },
        },
      });

      return serializeRestoration(restoration);
    };

    if (transactionClient) return run(transactionClient);
    return prisma.$transaction(run, { isolationLevel: "Serializable" });
  }
}

export const couponsService = new CouponsService();
