CREATE TYPE "BankAccountOwnerType" AS ENUM ('CUSTOMER', 'RIDER', 'RESTAURANT');
CREATE TYPE "BankAccountStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'CHANGE_PENDING', 'REVOKED');
CREATE TYPE "WithdrawalStatus" AS ENUM ('REQUESTED', 'RESERVED', 'PROCESSING', 'SUCCESSFUL', 'FAILED', 'REVERSED', 'CANCELLED', 'RECONCILIATION_REQUIRED');

CREATE TABLE "bank_accounts" (
  "id" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "ownerType" "BankAccountOwnerType" NOT NULL,
  "ownerId" UUID NOT NULL,
  "bankName" TEXT NOT NULL,
  "bankCode" TEXT NOT NULL,
  "accountNumberCiphertext" TEXT NOT NULL,
  "accountNumberLast4" TEXT NOT NULL,
  "verifiedAccountName" TEXT,
  "paystackRecipientCiphertext" TEXT,
  "status" "BankAccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "withdrawal_requests" (
  "id" UUID NOT NULL,
  "ownerType" "BankAccountOwnerType" NOT NULL,
  "ownerId" UUID NOT NULL,
  "bankAccountId" UUID NOT NULL,
  "walletAccountId" UUID NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "reference" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "status" "WithdrawalStatus" NOT NULL DEFAULT 'REQUESTED',
  "providerTransferCode" TEXT,
  "reservationTransactionId" UUID,
  "failureReason" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processingAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "withdrawal_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "withdrawal_requests_positive_amount" CHECK ("amountMinor" > 0)
);

CREATE UNIQUE INDEX "withdrawal_requests_reference_key" ON "withdrawal_requests"("reference");
CREATE UNIQUE INDEX "bank_accounts_idempotencyKey_key" ON "bank_accounts"("idempotencyKey");
CREATE UNIQUE INDEX "withdrawal_requests_idempotencyKey_key" ON "withdrawal_requests"("idempotencyKey");
CREATE UNIQUE INDEX "withdrawal_requests_providerTransferCode_key" ON "withdrawal_requests"("providerTransferCode");
CREATE UNIQUE INDEX "withdrawal_requests_reservationTransactionId_key" ON "withdrawal_requests"("reservationTransactionId");
CREATE INDEX "withdrawal_requests_ownerType_ownerId_createdAt_idx" ON "withdrawal_requests"("ownerType", "ownerId", "createdAt");
CREATE INDEX "withdrawal_requests_status_requestedAt_idx" ON "withdrawal_requests"("status", "requestedAt");
CREATE INDEX "bank_accounts_ownerType_ownerId_status_idx" ON "bank_accounts"("ownerType", "ownerId", "status");
CREATE INDEX "bank_accounts_ownerType_ownerId_isDefault_idx" ON "bank_accounts"("ownerType", "ownerId", "isDefault");
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_bankAccountId_fkey"
  FOREIGN KEY ("bankAccountId") REFERENCES "bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_walletAccountId_fkey"
  FOREIGN KEY ("walletAccountId") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "withdrawal_requests" ADD CONSTRAINT "withdrawal_requests_reservationTransactionId_fkey"
  FOREIGN KEY ("reservationTransactionId") REFERENCES "ledger_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
