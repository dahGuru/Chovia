-- Add provider namespace column to restaurants and addresses so placeId values
-- from Google, Geoapify, and OpenStreetMap are never confused across provider switches.
ALTER TABLE "restaurants"
  ADD COLUMN IF NOT EXISTS "placeProvider" TEXT;

ALTER TABLE "addresses"
  ADD COLUMN IF NOT EXISTS "placeProvider" TEXT;
