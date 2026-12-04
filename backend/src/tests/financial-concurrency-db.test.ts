import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../database/prisma.js";
import { couponsService } from "../modules/coupons/coupons.service.js";
import { bonusesService } from "../modules/bonuses/bonuses.service.js";
import { reviewsService } from "../modules/reviews/reviews.service.js";

const RUN_DB_CONCURRENCY = process.env.RUN_DB_CONCURRENCY_TESTS === "true";

describe.skipIf(!RUN_DB_CONCURRENCY)(
  "Real PostgreSQL Financial Concurrency Tests (Priority C)",
  () => {
    const createdUserIds: string[] = [];
    const createdRestaurantIds: string[] = [];
    const createdCouponIds: string[] = [];

    afterAll(async () => {
      // Clean up test fixtures in reverse dependency order
      await prisma.couponRestoration.deleteMany({
        where: { couponId: { in: createdCouponIds } },
      });
      await prisma.couponRedemption.deleteMany({
        where: { couponId: { in: createdCouponIds } },
      });
      await prisma.coupon.deleteMany({ where: { id: { in: createdCouponIds } } });
      await prisma.bonusTransaction.deleteMany({
        where: { bonusGrant: { customerUserId: { in: createdUserIds } } },
      });
      await prisma.bonusGrant.deleteMany({
        where: { customerUserId: { in: createdUserIds } },
      });
      await prisma.orderStatusHistory.deleteMany({
        where: { order: { restaurantId: { in: createdRestaurantIds } } },
      });
      await prisma.order.deleteMany({
        where: { restaurantId: { in: createdRestaurantIds } },
      });
      await prisma.restaurant.deleteMany({ where: { id: { in: createdRestaurantIds } } });
      await prisma.customerProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      // Ledger entries/accounts are immutable once POSTED (enforced by PostgreSQL trigger), so keep them in disposable DB.
    });

    it("serializes concurrent coupon redemptions on maxTotalRedemptions = 1", async () => {
      const uid = randomUUID();
      const restId = randomUUID();
      const orderId1 = randomUUID();
      const orderId2 = randomUUID();
      createdUserIds.push(uid);
      createdRestaurantIds.push(restId);

      await prisma.user.create({
        data: {
          id: uid,
          name: "Conc Customer",
          email: `conc.${uid}@chovia.test`,
          phone: `+23481${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
          passwordHash: "hash",
          role: "CUSTOMER",
          customerProfile: { create: { firstName: "Conc", lastName: "Customer" } },
        },
      });
      const profile = await prisma.customerProfile.findUniqueOrThrow({ where: { userId: uid } });

      await prisma.$executeRaw`
        INSERT INTO restaurants (
          id, "ownerUserId", name, phone, email, address, latitude, longitude, location, "maxDeliveryDistanceKm", "updatedAt"
        ) VALUES (
          ${restId}::uuid,
          ${uid}::uuid,
          'Conc Kitchen',
          ${`+23482${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`},
          ${`rest.${restId}@chovia.test`},
          '10 Admiralty Way, Lekki',
          6.4474,
          3.4723,
          ST_SetSRID(ST_MakePoint(3.4723, 6.4474), 4326),
          10.00,
          NOW()
        )
      `;

      for (const [idx, oid] of [orderId1, orderId2].entries()) {
        await prisma.order.create({
          data: {
            id: oid,
            orderNumber: `CONC-${idx}-${oid.slice(0, 6)}`,
            customerId: profile.id,
            restaurantId: restId,
            subtotal: 5000,
            deliveryFee: 500,
            totalAmount: 5500,
            restaurantCommission: 750,
            deliveryAddressText: "Lekki",
            deliveryLatitude: 6.4474,
            deliveryLongitude: 3.4723,
          },
        });
      }

      const code = `CONC${uid.slice(0, 6).toUpperCase()}`;
      const coupon = await couponsService.createCoupon(uid, {
        code,
        name: "Single Use",
        discountType: "FIXED_MINOR",
        discountValue: 50000,
        minOrderSubtotalMinor: 0,
        fundingSource: "PLATFORM",
        maxTotalRedemptions: 1,
        maxPerCustomer: 2,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      });
      createdCouponIds.push(coupon.id);

      const results = await Promise.allSettled([
        prisma.$transaction(
          (tx) =>
            couponsService.applyAtCheckout(tx, {
              couponCode: code,
              customerUserId: uid,
              orderId: orderId1,
              subtotalMinor: 500000n,
            }),
          { isolationLevel: "Serializable" },
        ),
        prisma.$transaction(
          (tx) =>
            couponsService.applyAtCheckout(tx, {
              couponCode: code,
              customerUserId: uid,
              orderId: orderId2,
              subtotalMinor: 500000n,
            }),
          { isolationLevel: "Serializable" },
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
    });

    it("serializes concurrent bonus redemptions so balance never goes negative", async () => {
      const uid = createdUserIds[0]!;
      const restId = createdRestaurantIds[0]!;
      const profile = await prisma.customerProfile.findUniqueOrThrow({ where: { userId: uid } });

      const orderIdA = randomUUID();
      const orderIdB = randomUUID();
      for (const [idx, oid] of [orderIdA, orderIdB].entries()) {
        await prisma.order.create({
          data: {
            id: oid,
            orderNumber: `BON-${idx}-${oid.slice(0, 6)}`,
            customerId: profile.id,
            restaurantId: restId,
            subtotal: 5000,
            deliveryFee: 500,
            totalAmount: 5500,
            restaurantCommission: 750,
            deliveryAddressText: "Lekki",
            deliveryLatitude: 6.4474,
            deliveryLongitude: 3.4723,
          },
        });
      }

      const grant = await bonusesService.issueBonus(
        uid,
        {
          customerUserId: uid,
          amountMinor: 100000, // ₦1,000
          reason: "Concurrency test",
          fundingClassification: "PLATFORM_BONUS",
          grantReference: `CONC-BG-${uid.slice(0, 8)}`,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
        `idem-conc-bg-${uid}`,
      );

      const results = await Promise.allSettled([
        prisma.$transaction(
          (tx) =>
            bonusesService.redeemForOrder(tx, {
              customerUserId: uid,
              orderId: orderIdA,
              requestedMinor: 60000n,
            }),
          { isolationLevel: "Serializable" },
        ),
        prisma.$transaction(
          (tx) =>
            bonusesService.redeemForOrder(tx, {
              customerUserId: uid,
              orderId: orderIdB,
              requestedMinor: 60000n,
            }),
          { isolationLevel: "Serializable" },
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const updatedGrant = await prisma.bonusGrant.findUniqueOrThrow({ where: { id: grant.id } });
      expect(updatedGrant.remainingMinor).toBe(40000n);
    });

    it("serializes concurrent restaurant review submissions and moderation without stale aggregates", async () => {
      const uid1 = randomUUID();
      const uid2 = randomUUID();
      const restId = randomUUID();
      const orderId1 = randomUUID();
      const orderId2 = randomUUID();
      createdUserIds.push(uid1, uid2);
      createdRestaurantIds.push(restId);

      for (const [idx, uid] of [uid1, uid2].entries()) {
        await prisma.user.create({
          data: {
            id: uid,
            email: `rev-conc-${idx}-${uid.slice(0, 6)}@test.chovia.local`,
            passwordHash: "x",
            name: `Rev User ${idx}`,
            firstName: "Rev",
            lastName: `User${idx}`,
            phone: `+2348099${String(Math.floor(Math.random() * 1e7)).padStart(7, "0")}`,
            role: "CUSTOMER",
            customerProfile: { create: { firstName: "Rev", lastName: `User${idx}` } },
          },
        });
      }

      await prisma.restaurant.create({
        data: {
          id: restId,
          name: "Concurrent Review Bistro",
          phone: "+2348011112233",
          address: "Victoria Island",
          latitude: 6.4281,
          longitude: 3.4219,
          status: "ACTIVE",
        },
      });

      const profiles = await prisma.customerProfile.findMany({
        where: { userId: { in: [uid1, uid2] } },
      });
      const prof1 = profiles.find((p) => p.userId === uid1)!;
      const prof2 = profiles.find((p) => p.userId === uid2)!;

      for (const [oid, pid, num] of [
        [orderId1, prof1.id, `ORD-R1-${restId.slice(0, 6)}`],
        [orderId2, prof2.id, `ORD-R2-${restId.slice(0, 6)}`],
      ] as const) {
        await prisma.order.create({
          data: {
            id: oid,
            orderNumber: num,
            customerId: pid,
            restaurantId: restId,
            status: "DELIVERED",
            subtotal: 5000,
            totalAmount: 5000,
            deliveryAddressText: "VI",
            deliveryLatitude: 6.4281,
            deliveryLongitude: 3.4219,
          },
        });
      }

      const [r1, r2] = await Promise.all([
        reviewsService.createRestaurantReview(uid1, orderId1, { rating: 5, comment: "Great" }),
        reviewsService.createRestaurantReview(uid2, orderId2, { rating: 3, comment: "Good" }),
      ]);

      const afterCreate = await prisma.restaurant.findUniqueOrThrow({ where: { id: restId } });
      expect(afterCreate.ratingCount).toBe(2);
      expect(Number(afterCreate.averageRating)).toBe(4);

      await Promise.all([
        reviewsService.moderateReview(uid1, "RESTAURANT", r2.id, { moderationStatus: "HIDDEN" }),
        reviewsService.updateRestaurantReview(uid1, orderId1, { rating: 4 }),
      ]);

      const afterMod = await prisma.restaurant.findUniqueOrThrow({ where: { id: restId } });
      expect(afterMod.ratingCount).toBe(1);
      expect(Number(afterMod.averageRating)).toBe(4);
      expect(r1.id).toBeTruthy();

      await prisma.restaurantReview.deleteMany({ where: { restaurantId: restId } });
    });
  },
);
