import { z } from "zod";

export const createCouponRequestSchema = z
  .object({
    code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/),
    name: z.string().trim().min(3).max(120),
    discountType: z.enum(["FIXED_MINOR", "PERCENTAGE_BPS"]),
    discountValue: z.number().int().positive(),
    maxDiscountMinor: z.number().int().positive().nullable().optional(),
    minOrderSubtotalMinor: z.number().int().min(0).default(0),
    fundingSource: z.enum(["PLATFORM", "RESTAURANT"]).default("PLATFORM"),
    maxTotalRedemptions: z.number().int().positive().nullable().optional(),
    maxPerCustomer: z.number().int().min(1).default(1),
    startsAt: z.string().datetime().optional(),
    expiresAt: z.string().datetime(),
  })
  .strict();

export type CreateCouponRequestDto = z.infer<typeof createCouponRequestSchema>;

export const restoreCouponRequestSchema = z
  .object({
    orderId: z.string().uuid(),
    triggerType: z.enum(["APPROVED_REFUND", "QUALIFYING_CANCELLATION"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const couponResponseSchema = z
  .object({
    id: z.string().uuid(),
    code: z.string(),
    name: z.string(),
    discountType: z.string(),
    discountValue: z.number().int(),
    maxDiscountMinor: z.number().int().nullable(),
    minOrderSubtotalMinor: z.number().int(),
    fundingSource: z.string(),
    maxTotalRedemptions: z.number().int().nullable(),
    maxPerCustomer: z.number().int(),
    isActive: z.boolean(),
    startsAt: z.string().datetime(),
    expiresAt: z.string().datetime(),
    createdAt: z.string().datetime(),
  })
  .strict();

export const validateCouponRequestSchema = z
  .object({
    couponCode: z.string().trim().min(3).max(40),
    subtotalMinor: z.number().int().nonnegative().safe(),
  })
  .strict();

export type ValidateCouponRequestDto = z.infer<typeof validateCouponRequestSchema>;

export const validateCouponResponseSchema = z
  .object({
    valid: z.boolean(),
    code: z.string(),
    name: z.string(),
    discountType: z.string(),
    discountMinor: z.number().int().nonnegative(),
    fundingSource: z.string(),
  })
  .strict();

export const couponRestorationResponseSchema = z
  .object({
    id: z.string().uuid(),
    redemptionId: z.string().uuid(),
    orderId: z.string().uuid(),
    couponId: z.string().uuid(),
    customerUserId: z.string().uuid(),
    reason: z.string(),
    triggerType: z.string(),
    originalExpiresAt: z.string().datetime(),
    restoredExpiresAt: z.string().datetime(),
    createdAt: z.string().datetime(),
  })
  .strict();
