-- Restaurant & Rider Reviews + Atomic Rating Summary Columns

CREATE TYPE "ReviewModerationStatus" AS ENUM (
  'PUBLISHED',
  'FLAGGED',
  'HIDDEN'
);

ALTER TABLE "restaurants"
  ADD COLUMN IF NOT EXISTS "averageRating" DECIMAL(3, 2),
  ADD COLUMN IF NOT EXISTS "ratingCount" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "rider_profiles"
  ADD COLUMN IF NOT EXISTS "averageRating" DECIMAL(3, 2),
  ADD COLUMN IF NOT EXISTS "ratingCount" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "restaurant_reviews" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "orderId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "restaurantId" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT,
  "editCount" INTEGER NOT NULL DEFAULT 0,
  "moderationStatus" "ReviewModerationStatus" NOT NULL DEFAULT 'PUBLISHED',
  "moderationNote" TEXT,
  "moderatedByUserId" UUID,
  "moderatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "restaurant_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "restaurant_reviews_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5)
);

CREATE TABLE "rider_reviews" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "orderId" UUID NOT NULL,
  "deliveryId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "riderId" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT,
  "editCount" INTEGER NOT NULL DEFAULT 0,
  "moderationStatus" "ReviewModerationStatus" NOT NULL DEFAULT 'PUBLISHED',
  "moderationNote" TEXT,
  "moderatedByUserId" UUID,
  "moderatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rider_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rider_reviews_rating_check" CHECK ("rating" >= 1 AND "rating" <= 5)
);

CREATE UNIQUE INDEX "restaurant_reviews_orderId_key" ON "restaurant_reviews"("orderId");
CREATE INDEX "restaurant_reviews_restaurantId_moderationStatus_createdAt_idx"
  ON "restaurant_reviews"("restaurantId", "moderationStatus", "createdAt");
CREATE INDEX "restaurant_reviews_customerId_createdAt_idx"
  ON "restaurant_reviews"("customerId", "createdAt");

CREATE UNIQUE INDEX "rider_reviews_orderId_key" ON "rider_reviews"("orderId");
CREATE UNIQUE INDEX "rider_reviews_deliveryId_key" ON "rider_reviews"("deliveryId");
CREATE INDEX "rider_reviews_riderId_moderationStatus_createdAt_idx"
  ON "rider_reviews"("riderId", "moderationStatus", "createdAt");
CREATE INDEX "rider_reviews_customerId_createdAt_idx"
  ON "rider_reviews"("customerId", "createdAt");

ALTER TABLE "restaurant_reviews"
  ADD CONSTRAINT "restaurant_reviews_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "restaurant_reviews_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "restaurant_reviews_restaurantId_fkey"
    FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "rider_reviews"
  ADD CONSTRAINT "rider_reviews_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "rider_reviews_deliveryId_fkey"
    FOREIGN KEY ("deliveryId") REFERENCES "deliveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "rider_reviews_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "rider_reviews_riderId_fkey"
    FOREIGN KEY ("riderId") REFERENCES "rider_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
