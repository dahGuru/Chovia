import { z } from "zod";

export const settlementIdParamsSchema = z
  .object({
    settlementId: z.string().uuid(),
  })
  .strict();

export const restaurantIdParamsSchema = z
  .object({
    restaurantId: z.string().uuid(),
  })
  .strict();

export const restaurantSettlementParamsSchema = z
  .object({
    restaurantId: z.string().uuid(),
    settlementId: z.string().uuid(),
  })
  .strict();

export const generateWeeklySettlementsRequestSchema = z
  .object({
    periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "periodStart must be YYYY-MM-DD"),
    periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "periodEnd must be YYYY-MM-DD"),
    restaurantId: z.string().uuid().optional(),
  })
  .strict();

export type GenerateWeeklySettlementsRequestDto = z.infer<
  typeof generateWeeklySettlementsRequestSchema
>;

export const listSettlementsQuerySchema = z
  .object({
    restaurantId: z.string().uuid().optional(),
    status: z
      .enum([
        "DRAFT",
        "PENDING_REVIEW",
        "APPROVED",
        "PROCESSING",
        "SUCCESSFUL",
        "FAILED",
        "REVERSED",
        "REJECTED",
      ])
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export type ListSettlementsQueryDto = z.infer<typeof listSettlementsQuerySchema>;

export const reviewSettlementRequestSchema = z
  .object({
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export type ReviewSettlementRequestDto = z.infer<typeof reviewSettlementRequestSchema>;

export const initiateSettlementPayoutRequestSchema = z
  .object({
    bankAccountId: z.string().uuid().optional(),
    reason: z.string().trim().min(5).max(500).optional(),
  })
  .strict();

export type InitiateSettlementPayoutRequestDto = z.infer<
  typeof initiateSettlementPayoutRequestSchema
>;

export const registerRestaurantBankAccountRequestSchema = z
  .object({
    bankCode: z.string().trim().min(1).max(32),
    accountNumber: z.string().regex(/^\d{10}$/, "Account number must be 10 digits"),
  })
  .strict();

export type RegisterRestaurantBankAccountRequestDto = z.infer<
  typeof registerRestaurantBankAccountRequestSchema
>;

export const settlementLineResponseSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    orderNumber: z.string().optional(),
    captureLedgerTransactionId: z.string().uuid(),
    grossMinor: z.number().int(),
    commissionMinor: z.number().int(),
    netPayableMinor: z.number().int(),
    createdAt: z.string().datetime(),
  })
  .strict();

export const settlementResponseSchema = z
  .object({
    id: z.string().uuid(),
    restaurantId: z.string().uuid(),
    restaurantName: z.string().optional(),
    periodStart: z.string(),
    periodEnd: z.string(),
    grossMinor: z.number().int(),
    commissionMinor: z.number().int(),
    adjustmentMinor: z.number().int(),
    netPayableMinor: z.number().int(),
    currency: z.string(),
    status: z.string(),
    payoutReference: z.string().nullable(),
    providerTransferCode: z.string().nullable(),
    bankAccountId: z.string().uuid().nullable(),
    ledgerTransactionId: z.string().uuid().nullable(),
    reviewReason: z.string().nullable(),
    failureReason: z.string().nullable(),
    reviewedByUserId: z.string().uuid().nullable(),
    reviewedAt: z.string().datetime().nullable(),
    processedAt: z.string().datetime().nullable(),
    completedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    lineCount: z.number().int().optional(),
    lines: z.array(settlementLineResponseSchema).optional(),
  })
  .strict();

export type SettlementResponseDto = z.infer<typeof settlementResponseSchema>;

export const paginatedSettlementsResponseSchema = z
  .object({
    items: z.array(settlementResponseSchema),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
    totalPages: z.number().int(),
  })
  .strict();

export const generateWeeklySettlementsResponseSchema = z
  .object({
    createdCount: z.number().int(),
    skippedCount: z.number().int(),
    settlements: z.array(settlementResponseSchema),
  })
  .strict();

export const restaurantBankAccountResponseSchema = z
  .object({
    id: z.string().uuid(),
    bankName: z.string(),
    accountNumber: z.string(),
    accountName: z.string().nullable(),
    isDefault: z.boolean(),
    status: z.string(),
    createdAt: z.string().datetime(),
  })
  .strict();
