-- Financial Operations Completion:
-- 1. RestaurantSettlement bankAccountId & failureReason
-- 2. WalletRefund (dedicated customer cash refund to wallet)
-- 3. BonusGrant & BonusTransaction (non-withdrawable admin-issued bonuses)
-- 4. Coupon, CouponRedemption & CouponRestoration

CREATE TYPE "WalletRefundStatus" AS ENUM (
  'PENDING_APPROVAL',
  'APPROVED',
  'CREDITED',
  'REJECTED',
  'FAILED',
  'REVERSED'
);

CREATE TYPE "WalletRefundEligibilityType" AS ENUM (
  'CUSTOMER_CHOICE',
  'SERVICE_RECOVERY_EXCEPTION'
);

CREATE TYPE "BonusGrantStatus" AS ENUM (
  'ACTIVE',
  'EXHAUSTED',
  'EXPIRED',
  'REVERSED'
);

CREATE TYPE "BonusTransactionType" AS ENUM (
  'ISSUED',
  'REDEEMED',
  'EXPIRED',
  'REVERSED'
);

CREATE TYPE "CouponDiscountType" AS ENUM (
  'FIXED_MINOR',
  'PERCENTAGE_BPS'
);

CREATE TYPE "CouponFundingSource" AS ENUM (
  'PLATFORM',
  'RESTAURANT'
);

CREATE TYPE "CouponRedemptionStatus" AS ENUM (
  'APPLIED',
  'CONSUMED',
  'RESTORED',
  'VOIDED'
);

ALTER TABLE "orders"
  ADD COLUMN "couponDiscountMinor" BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN "bonusAppliedMinor" BIGINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "orders_couponDiscountMinor_nonnegative" CHECK ("couponDiscountMinor" >= 0),
  ADD CONSTRAINT "orders_bonusAppliedMinor_nonnegative" CHECK ("bonusAppliedMinor" >= 0);

ALTER TABLE "restaurant_settlements"
  ADD COLUMN "bankAccountId" UUID,
  ADD COLUMN "failureReason" TEXT,
  ADD CONSTRAINT "restaurant_settlements_bankAccountId_fkey"
    FOREIGN KEY ("bankAccountId") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "wallet_refunds" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "paymentId" UUID NOT NULL,
  "customerUserId" UUID NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "status" "WalletRefundStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
  "eligibilityType" "WalletRefundEligibilityType" NOT NULL,
  "reason" TEXT NOT NULL,
  "reviewReason" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "requestedByUserId" UUID NOT NULL,
  "reviewedByUserId" UUID,
  "reviewedAt" TIMESTAMP(3),
  "ledgerTransactionId" UUID,
  "failureReason" TEXT,
  "creditedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "wallet_refunds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "wallet_refunds_positive_amount" CHECK ("amountMinor" > 0)
);

CREATE UNIQUE INDEX "wallet_refunds_idempotencyKey_key" ON "wallet_refunds"("idempotencyKey");
CREATE UNIQUE INDEX "wallet_refunds_ledgerTransactionId_key" ON "wallet_refunds"("ledgerTransactionId");
CREATE INDEX "wallet_refunds_orderId_idx" ON "wallet_refunds"("orderId");
CREATE INDEX "wallet_refunds_customerUserId_createdAt_idx" ON "wallet_refunds"("customerUserId", "createdAt");
CREATE INDEX "wallet_refunds_status_createdAt_idx" ON "wallet_refunds"("status", "createdAt");

ALTER TABLE "wallet_refunds"
  ADD CONSTRAINT "wallet_refunds_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "wallet_refunds_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "wallet_refunds_customerUserId_fkey"
    FOREIGN KEY ("customerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "wallet_refunds_ledgerTransactionId_fkey"
    FOREIGN KEY ("ledgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "bonus_grants" (
  "id" UUID NOT NULL,
  "customerUserId" UUID NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "remainingMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "reason" TEXT NOT NULL,
  "fundingClassification" TEXT NOT NULL DEFAULT 'PLATFORM_BONUS',
  "grantReference" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "issuedByUserId" UUID NOT NULL,
  "status" "BonusGrantStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "issueLedgerTransactionId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "bonus_grants_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bonus_grants_positive_amount" CHECK ("amountMinor" > 0),
  CONSTRAINT "bonus_grants_remaining_bounds" CHECK ("remainingMinor" >= 0 AND "remainingMinor" <= "amountMinor")
);

CREATE UNIQUE INDEX "bonus_grants_grantReference_key" ON "bonus_grants"("grantReference");
CREATE UNIQUE INDEX "bonus_grants_idempotencyKey_key" ON "bonus_grants"("idempotencyKey");
CREATE UNIQUE INDEX "bonus_grants_issueLedgerTransactionId_key" ON "bonus_grants"("issueLedgerTransactionId");
CREATE INDEX "bonus_grants_customerUserId_status_expiresAt_idx" ON "bonus_grants"("customerUserId", "status", "expiresAt");
CREATE INDEX "bonus_grants_status_expiresAt_idx" ON "bonus_grants"("status", "expiresAt");

ALTER TABLE "bonus_grants"
  ADD CONSTRAINT "bonus_grants_customerUserId_fkey"
    FOREIGN KEY ("customerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "bonus_grants_issueLedgerTransactionId_fkey"
    FOREIGN KEY ("issueLedgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "bonus_transactions" (
  "id" UUID NOT NULL,
  "bonusGrantId" UUID NOT NULL,
  "orderId" UUID,
  "type" "BonusTransactionType" NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "ledgerTransactionId" UUID,
  "actorUserId" UUID,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "bonus_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "bonus_transactions_positive_amount" CHECK ("amountMinor" > 0)
);

CREATE UNIQUE INDEX "bonus_transactions_idempotencyKey_key" ON "bonus_transactions"("idempotencyKey");
CREATE INDEX "bonus_transactions_bonusGrantId_createdAt_idx" ON "bonus_transactions"("bonusGrantId", "createdAt");
CREATE INDEX "bonus_transactions_orderId_idx" ON "bonus_transactions"("orderId");

ALTER TABLE "bonus_transactions"
  ADD CONSTRAINT "bonus_transactions_bonusGrantId_fkey"
    FOREIGN KEY ("bonusGrantId") REFERENCES "bonus_grants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "bonus_transactions_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "bonus_transactions_ledgerTransactionId_fkey"
    FOREIGN KEY ("ledgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "coupons" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "discountType" "CouponDiscountType" NOT NULL,
  "discountValue" INTEGER NOT NULL,
  "maxDiscountMinor" BIGINT,
  "minOrderSubtotalMinor" BIGINT NOT NULL DEFAULT 0,
  "fundingSource" "CouponFundingSource" NOT NULL DEFAULT 'PLATFORM',
  "maxTotalRedemptions" INTEGER,
  "maxPerCustomer" INTEGER NOT NULL DEFAULT 1,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdByUserId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "coupons_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "coupons_positive_discount" CHECK ("discountValue" > 0),
  CONSTRAINT "coupons_min_subtotal_nonnegative" CHECK ("minOrderSubtotalMinor" >= 0)
);

CREATE UNIQUE INDEX "coupons_code_key" ON "coupons"("code");
CREATE INDEX "coupons_isActive_expiresAt_idx" ON "coupons"("isActive", "expiresAt");

CREATE TABLE "coupon_redemptions" (
  "id" UUID NOT NULL,
  "couponId" UUID NOT NULL,
  "customerUserId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "discountMinor" BIGINT NOT NULL,
  "fundingSource" "CouponFundingSource" NOT NULL,
  "status" "CouponRedemptionStatus" NOT NULL DEFAULT 'APPLIED',
  "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "restoredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "coupon_redemptions_nonnegative_discount" CHECK ("discountMinor" >= 0)
);

CREATE UNIQUE INDEX "coupon_redemptions_orderId_key" ON "coupon_redemptions"("orderId");
CREATE INDEX "coupon_redemptions_couponId_customerUserId_status_idx" ON "coupon_redemptions"("couponId", "customerUserId", "status");
CREATE INDEX "coupon_redemptions_customerUserId_status_idx" ON "coupon_redemptions"("customerUserId", "status");

ALTER TABLE "coupon_redemptions"
  ADD CONSTRAINT "coupon_redemptions_couponId_fkey"
    FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "coupon_redemptions_customerUserId_fkey"
    FOREIGN KEY ("customerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "coupon_redemptions_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "coupon_restorations" (
  "id" UUID NOT NULL,
  "redemptionId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "couponId" UUID NOT NULL,
  "customerUserId" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "triggerType" TEXT NOT NULL,
  "originalExpiresAt" TIMESTAMP(3) NOT NULL,
  "restoredExpiresAt" TIMESTAMP(3) NOT NULL,
  "restoredByUserId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "coupon_restorations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupon_restorations_redemptionId_key" ON "coupon_restorations"("redemptionId");
CREATE UNIQUE INDEX "coupon_restorations_idempotencyKey_key" ON "coupon_restorations"("idempotencyKey");
CREATE INDEX "coupon_restorations_orderId_idx" ON "coupon_restorations"("orderId");
CREATE INDEX "coupon_restorations_customerUserId_createdAt_idx" ON "coupon_restorations"("customerUserId", "createdAt");

ALTER TABLE "coupon_restorations"
  ADD CONSTRAINT "coupon_restorations_redemptionId_fkey"
    FOREIGN KEY ("redemptionId") REFERENCES "coupon_redemptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "coupon_restorations_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "coupon_restorations_couponId_fkey"
    FOREIGN KEY ("couponId") REFERENCES "coupons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
