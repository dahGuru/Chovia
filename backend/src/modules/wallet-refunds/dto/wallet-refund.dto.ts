import { z } from "zod";

export const walletRefundIdParamsSchema = z
  .object({
    walletRefundId: z.string().uuid(),
  })
  .strict();

export const requestWalletRefundSchema = z
  .object({
    orderId: z.string().uuid(),
    amountMinor: z.number().int().positive().safe(),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export type RequestWalletRefundDto = z.infer<typeof requestWalletRefundSchema>;

export const adminCreateWalletRefundSchema = z
  .object({
    orderId: z.string().uuid(),
    amountMinor: z.number().int().positive().safe(),
    eligibilityType: z.enum(["CUSTOMER_CHOICE", "SERVICE_RECOVERY_EXCEPTION"]),
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export type AdminCreateWalletRefundDto = z.infer<typeof adminCreateWalletRefundSchema>;

export const reviewWalletRefundSchema = z
  .object({
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const listWalletRefundsQuerySchema = z
  .object({
    status: z
      .enum(["PENDING_APPROVAL", "APPROVED", "CREDITED", "REJECTED", "FAILED", "REVERSED"])
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const walletRefundResponseSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    orderNumber: z.string().optional(),
    paymentId: z.string().uuid(),
    customerUserId: z.string().uuid(),
    customerName: z.string().optional(),
    amountMinor: z.number().int(),
    currency: z.string(),
    status: z.string(),
    eligibilityType: z.string(),
    reason: z.string(),
    reviewReason: z.string().nullable(),
    failureReason: z.string().nullable(),
    ledgerTransactionId: z.string().uuid().nullable(),
    requestedByUserId: z.string().uuid(),
    reviewedByUserId: z.string().uuid().nullable(),
    reviewedAt: z.string().datetime().nullable(),
    creditedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();

export type WalletRefundResponseDto = z.infer<typeof walletRefundResponseSchema>;

export const paginatedWalletRefundsResponseSchema = z
  .object({
    items: z.array(walletRefundResponseSchema),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
    totalPages: z.number().int(),
  })
  .strict();
