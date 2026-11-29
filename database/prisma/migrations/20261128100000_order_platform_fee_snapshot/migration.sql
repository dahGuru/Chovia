-- Add explicit Order.platformFee snapshot column
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "platformFee" DECIMAL(12, 2) NOT NULL DEFAULT 0;

-- Validate existing historical records before backfilling platformFee
DO $$
DECLARE
  negative_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO negative_count
  FROM "orders"
  WHERE ("totalAmount" - "subtotal" - "deliveryFee") < 0;

  IF negative_count > 0 THEN
    RAISE EXCEPTION 'Cannot backfill orders.platformFee: % historical order(s) have totalAmount - subtotal - deliveryFee < 0', negative_count;
  END IF;
END $$;

-- Backfill historical platformFee from charged totals without overwriting historical values
UPDATE "orders"
SET "platformFee" = ROUND(("totalAmount" - "subtotal" - "deliveryFee")::numeric, 2)
WHERE "platformFee" = 0
  AND ("totalAmount" - "subtotal" - "deliveryFee") > 0;

-- Enforce non-negative platformFee invariant
ALTER TABLE "orders"
  DROP CONSTRAINT IF EXISTS "orders_platformFee_nonnegative_check";
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_platformFee_nonnegative_check" CHECK ("platformFee" >= 0);
