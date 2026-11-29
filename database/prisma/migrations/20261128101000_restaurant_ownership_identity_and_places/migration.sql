-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "RestaurantMembershipRole" AS ENUM ('RESTAURANT_OWNER', 'RESTAURANT_STAFF');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "IdentityChangeRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable: Optional Google Place IDs
ALTER TABLE "restaurants"
  ADD COLUMN IF NOT EXISTS "placeId" TEXT,
  ADD COLUMN IF NOT EXISTS "ownerUserId" UUID;

ALTER TABLE "addresses"
  ADD COLUMN IF NOT EXISTS "placeId" TEXT;

-- AlterTable: RestaurantStaffMembership role
ALTER TABLE "restaurant_staff_memberships"
  ADD COLUMN IF NOT EXISTS "role" "RestaurantMembershipRole" NOT NULL DEFAULT 'RESTAURANT_STAFF';

-- Backfill Restaurant.ownerUserId from earliest active membership (or earliest membership if none active)
UPDATE "restaurants" r
SET "ownerUserId" = m."userId"
FROM (
  SELECT DISTINCT ON ("restaurantId")
    "restaurantId",
    "userId"
  FROM "restaurant_staff_memberships"
  ORDER BY
    "restaurantId",
    CASE WHEN "status" = 'ACTIVE' THEN 0 ELSE 1 END ASC,
    "createdAt" ASC
) m
WHERE r."id" = m."restaurantId"
  AND r."ownerUserId" IS NULL;

-- Validate ownership backfill before enforcing NOT NULL and UNIQUE
DO $$
DECLARE
  missing_owner_ids TEXT;
  duplicate_owner_ids TEXT;
BEGIN
  SELECT STRING_AGG(id::text, ', ') INTO missing_owner_ids
  FROM "restaurants"
  WHERE "ownerUserId" IS NULL;

  IF missing_owner_ids IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot enforce Restaurant.ownerUserId: restaurants missing membership/owner: %', missing_owner_ids;
  END IF;

  SELECT STRING_AGG("ownerUserId"::text, ', ') INTO duplicate_owner_ids
  FROM (
    SELECT "ownerUserId"
    FROM "restaurants"
    GROUP BY "ownerUserId"
    HAVING COUNT(*) > 1
  ) dup;

  IF duplicate_owner_ids IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot enforce unique Restaurant.ownerUserId: accounts owning multiple restaurants: %', duplicate_owner_ids;
  END IF;
END $$;

-- Sync RESTAURANT_OWNER membership role for the resolved owner of each restaurant
UPDATE "restaurant_staff_memberships" rsm
SET "role" = 'RESTAURANT_OWNER'::"RestaurantMembershipRole"
FROM "restaurants" r
WHERE rsm."restaurantId" = r."id"
  AND rsm."userId" = r."ownerUserId";

-- Enforce NOT NULL, UNIQUE, and FK on Restaurant.ownerUserId
ALTER TABLE "restaurants"
  ALTER COLUMN "ownerUserId" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "restaurants_ownerUserId_key" ON "restaurants"("ownerUserId");

ALTER TABLE "restaurants"
  DROP CONSTRAINT IF EXISTS "restaurants_ownerUserId_fkey";
ALTER TABLE "restaurants"
  ADD CONSTRAINT "restaurants_ownerUserId_fkey"
  FOREIGN KEY ("ownerUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateIndex on restaurant_staff_memberships
CREATE INDEX IF NOT EXISTS "restaurant_staff_memberships_restaurantId_role_status_idx"
  ON "restaurant_staff_memberships"("restaurantId", "role", "status");

-- CreateTable: restaurant_identity_change_requests
CREATE TABLE IF NOT EXISTS "restaurant_identity_change_requests" (
  "id" UUID NOT NULL,
  "restaurantId" UUID NOT NULL,
  "requestedByUserId" UUID NOT NULL,
  "status" "IdentityChangeRequestStatus" NOT NULL DEFAULT 'PENDING',
  "currentValues" JSONB NOT NULL,
  "proposedValues" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "rejectionReason" TEXT,
  "reviewedByUserId" UUID,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "restaurant_identity_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "restaurant_identity_change_requests_restaurantId_status_idx"
  ON "restaurant_identity_change_requests"("restaurantId", "status");

CREATE INDEX IF NOT EXISTS "restaurant_identity_change_requests_status_createdAt_idx"
  ON "restaurant_identity_change_requests"("status", "createdAt");

CREATE INDEX IF NOT EXISTS "restaurant_identity_change_requests_requestedByUserId_idx"
  ON "restaurant_identity_change_requests"("requestedByUserId");

-- Enforce at most one PENDING identity change request per restaurant
CREATE UNIQUE INDEX IF NOT EXISTS "restaurant_identity_change_requests_one_pending_per_restaurant"
  ON "restaurant_identity_change_requests"("restaurantId")
  WHERE "status" = 'PENDING';

ALTER TABLE "restaurant_identity_change_requests"
  DROP CONSTRAINT IF EXISTS "restaurant_identity_change_requests_restaurantId_fkey";
ALTER TABLE "restaurant_identity_change_requests"
  ADD CONSTRAINT "restaurant_identity_change_requests_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "restaurant_identity_change_requests"
  DROP CONSTRAINT IF EXISTS "restaurant_identity_change_requests_requestedByUserId_fkey";
ALTER TABLE "restaurant_identity_change_requests"
  ADD CONSTRAINT "restaurant_identity_change_requests_requestedByUserId_fkey"
  FOREIGN KEY ("requestedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "restaurant_identity_change_requests"
  DROP CONSTRAINT IF EXISTS "restaurant_identity_change_requests_reviewedByUserId_fkey";
ALTER TABLE "restaurant_identity_change_requests"
  ADD CONSTRAINT "restaurant_identity_change_requests_reviewedByUserId_fkey"
  FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
