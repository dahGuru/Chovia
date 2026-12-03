CREATE TYPE "PaymentAttemptStatus" AS ENUM (
  'INITIALIZING',
  'PENDING',
  'SUCCESS',
  'FAILED',
  'ABANDONED',
  'RECONCILIATION_REQUIRED'
);

CREATE TABLE "payment_attempts" (
  "id" UUID NOT NULL,
  "paymentId" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "status" "PaymentAttemptStatus" NOT NULL DEFAULT 'INITIALIZING',
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "authorizationUrl" TEXT,
  "accessCode" TEXT,
  "providerTransactionId" TEXT,
  "providerResponse" JSONB,
  "initializedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- Preserve all pre-upgrade payments as the first known immutable attempt.
INSERT INTO "payment_attempts" (
  "id", "paymentId", "reference", "attemptNumber", "status", "amount", "currency",
  "providerTransactionId", "providerResponse", "initializedAt", "completedAt", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(), "id", "providerReference", 1,
  CASE "status"::text
    WHEN 'SUCCESS' THEN 'SUCCESS'::"PaymentAttemptStatus"
    WHEN 'FAILED' THEN 'FAILED'::"PaymentAttemptStatus"
    WHEN 'ABANDONED' THEN 'ABANDONED'::"PaymentAttemptStatus"
    ELSE 'PENDING'::"PaymentAttemptStatus"
  END,
  "amount", "currency", "providerTransactionId", "providerResponse", "createdAt", "paidAt", "createdAt", "updatedAt"
FROM "payments";

CREATE UNIQUE INDEX "payment_attempts_reference_key" ON "payment_attempts"("reference");
CREATE UNIQUE INDEX "payment_attempts_providerTransactionId_key" ON "payment_attempts"("providerTransactionId");
CREATE UNIQUE INDEX "payment_attempts_paymentId_attemptNumber_key" ON "payment_attempts"("paymentId", "attemptNumber");
CREATE INDEX "payment_attempts_paymentId_status_createdAt_idx" ON "payment_attempts"("paymentId", "status", "createdAt");
CREATE INDEX "payment_attempts_status_initializedAt_idx" ON "payment_attempts"("status", "initializedAt");
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_paymentId_fkey"
  FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "chovia_guard_payment_attempt_reference"() RETURNS TRIGGER AS $$
BEGIN
  IF NEW."reference" <> OLD."reference"
    OR NEW."paymentId" <> OLD."paymentId"
    OR NEW."attemptNumber" <> OLD."attemptNumber"
    OR NEW."amount" <> OLD."amount"
    OR NEW."currency" <> OLD."currency" THEN
    RAISE EXCEPTION 'Payment attempt identity and checkout values are immutable';
  END IF;
  IF OLD."status" = 'SUCCESS'::"PaymentAttemptStatus" AND NEW."status" <> 'SUCCESS'::"PaymentAttemptStatus" THEN
    RAISE EXCEPTION 'A successful payment attempt cannot be downgraded';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "payment_attempt_identity_guard"
  BEFORE UPDATE ON "payment_attempts"
  FOR EACH ROW EXECUTE FUNCTION "chovia_guard_payment_attempt_reference"();
