import { z } from "zod";

export const bonusGrantIdParamsSchema = z
  .object({
    bonusGrantId: z.string().uuid(),
  })
  .strict();

export const issueBonusRequestSchema = z
  .object({
    customerUserId: z.string().uuid(),
    amountMinor: z.number().int().positive().safe(),
    reason: z.string().trim().min(5).max(500),
    fundingClassification: z
      .enum(["PLATFORM_BONUS", "SERVICE_RECOVERY_NONWITHDRAWABLE", "MARKETING_CAMPAIGN"])
      .default("PLATFORM_BONUS"),
    grantReference: z.string().trim().min(3).max(128),
    expiresAt: z.string().datetime(),
  })
  .strict();

export type IssueBonusRequestDto = z.infer<typeof issueBonusRequestSchema>;

export const reverseBonusRequestSchema = z
  .object({
    reason: z.string().trim().min(5).max(500),
  })
  .strict();

export const listBonusesQuerySchema = z
  .object({
    customerUserId: z.string().uuid().optional(),
    status: z.enum(["ACTIVE", "EXHAUSTED", "EXPIRED", "REVERSED"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export const bonusTransactionResponseSchema = z
  .object({
    id: z.string().uuid(),
    bonusGrantId: z.string().uuid(),
    orderId: z.string().uuid().nullable(),
    type: z.string(),
    amountMinor: z.number().int(),
    ledgerTransactionId: z.string().uuid().nullable(),
    reason: z.string().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();

export const bonusGrantResponseSchema = z
  .object({
    id: z.string().uuid(),
    customerUserId: z.string().uuid(),
    customerName: z.string().optional(),
    amountMinor: z.number().int(),
    remainingMinor: z.number().int(),
    currency: z.string(),
    reason: z.string(),
    fundingClassification: z.string(),
    grantReference: z.string(),
    status: z.string(),
    expiresAt: z.string().datetime(),
    issuedByUserId: z.string().uuid(),
    issueLedgerTransactionId: z.string().uuid().nullable(),
    createdAt: z.string().datetime(),
    transactions: z.array(bonusTransactionResponseSchema).optional(),
  })
  .strict();

export type BonusGrantResponseDto = z.infer<typeof bonusGrantResponseSchema>;

export const paginatedBonusesResponseSchema = z
  .object({
    items: z.array(bonusGrantResponseSchema),
    total: z.number().int(),
    page: z.number().int(),
    limit: z.number().int(),
    totalPages: z.number().int(),
  })
  .strict();

export const customerBonusSummaryResponseSchema = z
  .object({
    currency: z.string(),
    nonWithdrawableBalanceMinor: z.number().int(),
    activeGrants: z.array(bonusGrantResponseSchema),
    recentTransactions: z.array(bonusTransactionResponseSchema),
  })
  .strict();
