CREATE TYPE "RestaurantSettlementStatus" AS ENUM (
  'DRAFT', 'PENDING_REVIEW', 'APPROVED', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'REVERSED', 'REJECTED'
);

ALTER TABLE "orders"
  ADD COLUMN "restaurantCommissionRateBps" INTEGER NOT NULL DEFAULT 1500,
  ADD CONSTRAINT "orders_restaurantCommissionRateBps_range"
    CHECK ("restaurantCommissionRateBps" BETWEEN 0 AND 10000);

ALTER TABLE "commission_configs"
  ADD COLUMN "restaurantId" UUID,
  ADD COLUMN "rateBps" INTEGER,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD CONSTRAINT "commission_configs_rateBps_range"
    CHECK ("rateBps" IS NULL OR "rateBps" BETWEEN 0 AND 10000),
  ADD CONSTRAINT "commission_configs_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "restaurant_settlements" (
  "id" UUID NOT NULL,
  "restaurantId" UUID NOT NULL,
  "periodStart" DATE NOT NULL,
  "periodEnd" DATE NOT NULL,
  "grossMinor" BIGINT NOT NULL,
  "commissionMinor" BIGINT NOT NULL,
  "adjustmentMinor" BIGINT NOT NULL DEFAULT 0,
  "netPayableMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "status" "RestaurantSettlementStatus" NOT NULL DEFAULT 'DRAFT',
  "idempotencyKey" TEXT NOT NULL,
  "payoutReference" TEXT,
  "providerTransferCode" TEXT,
  "ledgerTransactionId" UUID,
  "reviewReason" TEXT,
  "reviewedByUserId" UUID,
  "reviewedAt" TIMESTAMP(3),
  "processedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "restaurant_settlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "restaurant_settlements_period_check" CHECK ("periodEnd" >= "periodStart"),
  CONSTRAINT "restaurant_settlements_nonnegative_amounts" CHECK (
    "grossMinor" >= 0 AND "commissionMinor" >= 0 AND "netPayableMinor" >= 0
  )
);

CREATE TABLE "restaurant_settlement_lines" (
  "id" UUID NOT NULL,
  "settlementId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "captureLedgerTransactionId" UUID NOT NULL,
  "grossMinor" BIGINT NOT NULL,
  "commissionMinor" BIGINT NOT NULL,
  "netPayableMinor" BIGINT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "restaurant_settlement_lines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "restaurant_settlement_lines_amounts_check" CHECK (
    "grossMinor" >= 0 AND "commissionMinor" >= 0 AND "netPayableMinor" >= 0
  )
);

CREATE UNIQUE INDEX "commission_configs_idempotencyKey_key" ON "commission_configs"("idempotencyKey");
CREATE INDEX "commission_configs_type_restaurantId_status_idx" ON "commission_configs"("type", "restaurantId", "status");
CREATE UNIQUE INDEX "restaurant_settlements_idempotencyKey_key" ON "restaurant_settlements"("idempotencyKey");
CREATE UNIQUE INDEX "restaurant_settlements_payoutReference_key" ON "restaurant_settlements"("payoutReference");
CREATE UNIQUE INDEX "restaurant_settlements_providerTransferCode_key" ON "restaurant_settlements"("providerTransferCode");
CREATE UNIQUE INDEX "restaurant_settlements_ledgerTransactionId_key" ON "restaurant_settlements"("ledgerTransactionId");
CREATE UNIQUE INDEX "restaurant_settlements_restaurantId_periodStart_periodEnd_key"
  ON "restaurant_settlements"("restaurantId", "periodStart", "periodEnd");
CREATE INDEX "restaurant_settlements_restaurantId_createdAt_idx"
  ON "restaurant_settlements"("restaurantId", "createdAt");
CREATE INDEX "restaurant_settlements_status_createdAt_idx" ON "restaurant_settlements"("status", "createdAt");
CREATE UNIQUE INDEX "restaurant_settlement_lines_settlementId_orderId_key"
  ON "restaurant_settlement_lines"("settlementId", "orderId");
CREATE INDEX "restaurant_settlement_lines_orderId_idx" ON "restaurant_settlement_lines"("orderId");
CREATE INDEX "restaurant_settlement_lines_captureLedgerTransactionId_idx"
  ON "restaurant_settlement_lines"("captureLedgerTransactionId");

ALTER TABLE "restaurant_settlements"
  ADD CONSTRAINT "restaurant_settlements_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "restaurant_settlements_ledgerTransactionId_fkey"
    FOREIGN KEY ("ledgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "restaurant_settlement_lines"
  ADD CONSTRAINT "restaurant_settlement_lines_settlementId_fkey"
    FOREIGN KEY ("settlementId") REFERENCES "restaurant_settlements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "restaurant_settlement_lines_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "restaurant_settlement_lines_captureLedgerTransactionId_fkey"
    FOREIGN KEY ("captureLedgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
