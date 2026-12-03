DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    RAISE EXCEPTION 'PostGIS extension is not installed';
  END IF;

  IF to_regclass('public.ledger_transactions') IS NULL THEN
    RAISE EXCEPTION 'Financial ledger migration was not applied';
  END IF;

  IF to_regclass('public.payment_attempts') IS NULL THEN
    RAISE EXCEPTION 'Payment-attempt migration was not applied';
  END IF;

  IF to_regclass('public.ledger_accounts') IS NULL
    OR to_regclass('public.ledger_entries') IS NULL
    OR to_regclass('public.bank_accounts') IS NULL
    OR to_regclass('public.withdrawal_requests') IS NULL
    OR to_regclass('public.refunds') IS NULL
    OR to_regclass('public.restaurant_settlements') IS NULL
    OR to_regclass('public.restaurant_settlement_lines') IS NULL
    OR to_regclass('public.wallet_refunds') IS NULL
    OR to_regclass('public.bonus_grants') IS NULL
    OR to_regclass('public.bonus_transactions') IS NULL
    OR to_regclass('public.coupons') IS NULL
    OR to_regclass('public.coupon_redemptions') IS NULL
    OR to_regclass('public.coupon_restorations') IS NULL THEN
    RAISE EXCEPTION 'One or more financial tables are missing';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'payment_attempts_reference_key')
    OR NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'ledger_transactions_idempotencyKey_key')
    OR NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND indexname = 'withdrawal_requests_idempotencyKey_key') THEN
    RAISE EXCEPTION 'Financial idempotency/uniqueness indexes are missing';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_attempts_paymentId_fkey')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ledger_entries_ledgerTransactionId_fkey')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ledger_entries_ledgerAccountId_fkey')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withdrawal_requests_walletAccountId_fkey')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withdrawal_requests_bankAccountId_fkey') THEN
    RAISE EXCEPTION 'One or more financial foreign keys are missing';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ledger_entries_positive_amount')
    OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'withdrawal_requests_positive_amount') THEN
    RAISE EXCEPTION 'Financial amount constraints are missing';
  END IF;

  PERFORM postgis_full_version();
END
$check$;
