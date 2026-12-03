CREATE TYPE "LedgerAccountOwnerType" AS ENUM ('PLATFORM', 'CUSTOMER', 'RIDER', 'RESTAURANT');
CREATE TYPE "LedgerAccountCategory" AS ENUM (
  'CUSTOMER_REFUND_AVAILABLE', 'CUSTOMER_BONUS', 'CUSTOMER_PROMO',
  'RIDER_PENDING', 'RIDER_AVAILABLE', 'RIDER_RESERVED',
  'RESTAURANT_SETTLEMENT_PAYABLE', 'PLATFORM_REVENUE',
  'PAYMENT_CLEARING', 'REFUND_CLEARING', 'PAYOUT_CLEARING'
);
CREATE TYPE "LedgerSide" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "LedgerTransactionStatus" AS ENUM ('DRAFT', 'POSTED', 'REVERSED');

CREATE TABLE "ledger_accounts" (
  "id" UUID NOT NULL,
  "accountCode" TEXT NOT NULL,
  "ownerType" "LedgerAccountOwnerType" NOT NULL,
  "ownerId" UUID,
  "category" "LedgerAccountCategory" NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "normalSide" "LedgerSide" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ledger_transactions" (
  "id" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "externalReference" TEXT,
  "status" "LedgerTransactionStatus" NOT NULL DEFAULT 'DRAFT',
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "description" TEXT NOT NULL,
  "metadata" JSONB,
  "postedAt" TIMESTAMP(3),
  "reversedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ledger_entries" (
  "id" UUID NOT NULL,
  "ledgerTransactionId" UUID NOT NULL,
  "ledgerAccountId" UUID NOT NULL,
  "side" "LedgerSide" NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ledger_entries_positive_amount" CHECK ("amountMinor" > 0)
);

CREATE UNIQUE INDEX "ledger_accounts_accountCode_key" ON "ledger_accounts"("accountCode");
CREATE INDEX "ledger_accounts_ownerType_ownerId_category_idx" ON "ledger_accounts"("ownerType", "ownerId", "category");
CREATE UNIQUE INDEX "ledger_transactions_idempotencyKey_key" ON "ledger_transactions"("idempotencyKey");
CREATE INDEX "ledger_transactions_externalReference_idx" ON "ledger_transactions"("externalReference");
CREATE INDEX "ledger_transactions_status_createdAt_idx" ON "ledger_transactions"("status", "createdAt");
CREATE INDEX "ledger_entries_ledgerAccountId_createdAt_idx" ON "ledger_entries"("ledgerAccountId", "createdAt");
CREATE INDEX "ledger_entries_ledgerTransactionId_idx" ON "ledger_entries"("ledgerTransactionId");
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_ledgerTransactionId_fkey"
  FOREIGN KEY ("ledgerTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_ledgerAccountId_fkey"
  FOREIGN KEY ("ledgerAccountId") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "chovia_guard_ledger_entries"() RETURNS TRIGGER AS $$
DECLARE transaction_status "LedgerTransactionStatus";
DECLARE transaction_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    transaction_id := OLD."ledgerTransactionId";
  ELSE
    transaction_id := NEW."ledgerTransactionId";
  END IF;
  SELECT "status" INTO transaction_status FROM "ledger_transactions" WHERE "id" = transaction_id;
  IF transaction_status IS DISTINCT FROM 'DRAFT'::"LedgerTransactionStatus" THEN
    RAISE EXCEPTION 'Ledger entries can only be changed while their transaction is DRAFT';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ledger_entries_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "chovia_guard_ledger_entries"();

CREATE FUNCTION "chovia_validate_ledger_transaction"() RETURNS TRIGGER AS $$
DECLARE debit_total BIGINT;
DECLARE credit_total BIGINT;
DECLARE entry_count INTEGER;
BEGIN
  IF OLD."status" = 'REVERSED'::"LedgerTransactionStatus" THEN
    RAISE EXCEPTION 'A reversed ledger transaction is immutable';
  END IF;
  IF OLD."status" = 'POSTED'::"LedgerTransactionStatus" THEN
    IF NEW."status" <> 'REVERSED'::"LedgerTransactionStatus"
      OR (to_jsonb(NEW) - 'status' - 'reversedAt') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'reversedAt') THEN
      RAISE EXCEPTION 'A posted ledger transaction is immutable and may only be reversed';
    END IF;
  END IF;
  IF NEW."status" = 'POSTED'::"LedgerTransactionStatus" AND OLD."status" = 'DRAFT'::"LedgerTransactionStatus" THEN
    SELECT COALESCE(SUM("amountMinor") FILTER (WHERE "side" = 'DEBIT'), 0),
           COALESCE(SUM("amountMinor") FILTER (WHERE "side" = 'CREDIT'), 0),
           COUNT(*)
      INTO debit_total, credit_total, entry_count
      FROM "ledger_entries" WHERE "ledgerTransactionId" = NEW."id";
    IF entry_count < 2 OR debit_total <> credit_total THEN
      RAISE EXCEPTION 'Ledger transaction must contain at least two balanced entries';
    END IF;
    NEW."postedAt" := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "ledger_transaction_posting_guard"
  BEFORE UPDATE ON "ledger_transactions"
  FOR EACH ROW EXECUTE FUNCTION "chovia_validate_ledger_transaction"();
