import { z } from "zod";

export const walletBankSchema = z.object({ name: z.string(), code: z.string() }).strict();
export const listWalletBanksResponseSchema = z
  .object({ banks: z.array(walletBankSchema) })
  .strict();
export const walletBankAccountResponseSchema = z
  .object({
    id: z.string().uuid(),
    bankName: z.string(),
    accountNumber: z.string(),
    accountName: z.string().nullable(),
    isDefault: z.boolean(),
    status: z.enum(["PENDING_VERIFICATION", "VERIFIED", "CHANGE_PENDING", "REVOKED"]),
    createdAt: z.string().datetime(),
  })
  .strict();
export const walletBankAccountsResponseSchema = z
  .object({ accounts: z.array(walletBankAccountResponseSchema) })
  .strict();
export const walletWithdrawalResponseSchema = z
  .object({
    id: z.string().uuid(),
    amountMinor: z.number().int().nonnegative(),
    status: z.enum([
      "REQUESTED",
      "RESERVED",
      "PROCESSING",
      "SUCCESSFUL",
      "FAILED",
      "REVERSED",
      "CANCELLED",
      "RECONCILIATION_REQUIRED",
    ]),
    reference: z.string(),
    createdAt: z.string().datetime(),
    completedAt: z.string().datetime().nullable(),
  })
  .strict();
export const walletSummaryResponseSchema = z
  .object({
    currency: z.literal("NGN"),
    availableMinor: z.number().int(),
    bonusMinor: z.number().int().nonnegative(),
    promotionalMinor: z.number().int().nonnegative(),
    totalEarningsMinor: z.number().int().nonnegative(),
    pendingMinor: z.number().int().nonnegative(),
    reservedMinor: z.number().int().nonnegative(),
    withdrawnMinor: z.number().int().nonnegative(),
    withdrawals: z.array(walletWithdrawalResponseSchema),
  })
  .strict();
export const createWithdrawalResponseSchema = z
  .object({
    id: z.string().uuid(),
    reference: z.string(),
    amountMinor: z.number().int().positive(),
    status: z.enum([
      "REQUESTED",
      "RESERVED",
      "PROCESSING",
      "SUCCESSFUL",
      "FAILED",
      "REVERSED",
      "CANCELLED",
      "RECONCILIATION_REQUIRED",
    ]),
  })
  .strict();
export const walletTransactionSchema = z
  .object({
    id: z.string().uuid(),
    transactionId: z.string().uuid(),
    category: z.string(),
    side: z.enum(["DEBIT", "CREDIT"]),
    amountMinor: z.number().int().positive(),
    currency: z.string(),
    description: z.string(),
    reference: z.string().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();
export const walletTransactionsResponseSchema = z
  .object({ transactions: z.array(walletTransactionSchema) })
  .strict();
