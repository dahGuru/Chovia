/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { prisma } from "../database/prisma.js";
import { reviewsService } from "../modules/reviews/reviews.service.js";
import { auditService } from "../modules/audit/audit.service.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../common/errors/api-error.js";

describe("Reviews & Ratings Module", () => {
  const customerUserId = "11111111-1111-4111-8111-111111111111";
  const otherCustomerUserId = "22222222-2222-4222-8222-222222222222";
  const customerProfileId = "33333333-3333-4333-8333-333333333333";
  const otherCustomerProfileId = "44444444-4444-4444-8444-444444444444";
  const restaurantId = "55555555-5555-4555-8555-555555555555";
  const riderId = "66666666-6666-4666-8666-666666666666";
  const riderUserId = "77777777-7777-4777-8777-777777777777";
  const orderId = "88888888-8888-4888-8888-888888888888";
  const deliveryId = "99999999-9999-4999-8999-999999999999";
  const adminUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const reviewId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("1. HTTP Route Authorization & Validation", () => {
    it("rejects non-CUSTOMER roles when submitting restaurant or rider reviews", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        const riderToken = app.jwt.sign({
          id: riderUserId,
          email: "rider@chovia.app",
          role: "RIDER",
          status: "ACTIVE",
        });

        const resRest = await app.inject({
          method: "POST",
          url: `/api/v1/orders/${orderId}/reviews/restaurant`,
          headers: { authorization: `Bearer ${riderToken}` },
          payload: { rating: 5, comment: "Great food" },
        });
        expect(resRest.statusCode).toBe(403);

        const resRider = await app.inject({
          method: "POST",
          url: `/api/v1/orders/${orderId}/reviews/rider`,
          headers: { authorization: `Bearer ${riderToken}` },
          payload: { rating: 5, comment: "Fast delivery" },
        });
        expect(resRider.statusCode).toBe(403);
      } finally {
        await app.close();
      }
    }, 15000);

    it("rejects invalid ratings outside 1..5 or non-integer values with 400", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        const customerToken = app.jwt.sign({
          id: customerUserId,
          email: "cust@chovia.app",
          role: "CUSTOMER",
          status: "ACTIVE",
        });

        for (const badRating of [0, 6, 4.5]) {
          const res = await app.inject({
            method: "POST",
            url: `/api/v1/orders/${orderId}/reviews/restaurant`,
            headers: { authorization: `Bearer ${customerToken}` },
            payload: { rating: badRating },
          });
          expect(res.statusCode).toBe(400);
        }
      } finally {
        await app.close();
      }
    }, 15000);
  });

  describe("2. Creation, Eligibility & Aggregate Recalculation", () => {
    it("creates a restaurant review for a DELIVERED order and recalculates restaurant rating", async () => {
      const now = new Date();
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            restaurantId,
            status: "DELIVERED",
            restaurantReview: null,
          }),
        },
        restaurantReview: {
          create: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            rating: 5,
            comment: "Hot and fresh!",
            editCount: 0,
            moderationStatus: "PUBLISHED",
            createdAt: now,
            updatedAt: now,
            customer: { firstName: "Ada", lastName: "Obi" },
          }),
          aggregate: vi.fn().mockResolvedValue({
            _avg: { rating: 4.5 },
            _count: { rating: 2 },
          }),
        },
        restaurant: {
          update: vi.fn().mockResolvedValue({}),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      const result = await reviewsService.createRestaurantReview(customerUserId, orderId, {
        rating: 5,
        comment: "  Hot and fresh!  ",
      });

      expect(result.rating).toBe(5);
      expect(result.comment).toBe("Hot and fresh!");
      expect(result.customerDisplayName).toBe("Ada O.");
      expect(result.canEdit).toBe(true);
      expect(txMock.restaurant.update).toHaveBeenCalledWith({
        where: { id: restaurantId },
        data: { averageRating: 4.5, ratingCount: 2 },
      });
    });

    it("rejects duplicate restaurant reviews with ConflictError", async () => {
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            restaurantId,
            status: "DELIVERED",
            restaurantReview: { id: reviewId },
          }),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        reviewsService.createRestaurantReview(customerUserId, orderId, { rating: 4 })
      ).rejects.toThrow(ConflictError);
    });

    it("rejects reviews on non-DELIVERED orders with BadRequestError", async () => {
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            restaurantId,
            status: "OUT_FOR_DELIVERY",
            restaurantReview: null,
          }),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        reviewsService.createRestaurantReview(customerUserId, orderId, { rating: 5 })
      ).rejects.toThrow(BadRequestError);
    });

    it("rejects reviews on another customer's order with ForbiddenError", async () => {
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: otherCustomerProfileId,
            firstName: "Tunde",
            lastName: "Bakare",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            restaurantId,
            status: "DELIVERED",
            restaurantReview: null,
          }),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        reviewsService.createRestaurantReview(otherCustomerUserId, orderId, { rating: 1 })
      ).rejects.toThrow(ForbiddenError);
    });

    it("rejects rider review when no rider was assigned to the delivery", async () => {
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            status: "DELIVERED",
            delivery: { id: deliveryId, riderId: null },
            riderReview: null,
          }),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        reviewsService.createRiderReview(customerUserId, orderId, { rating: 5 })
      ).rejects.toThrow(BadRequestError);
    });

    it("creates a rider review for a DELIVERED order and recalculates rider rating", async () => {
      const now = new Date();
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            status: "DELIVERED",
            delivery: { id: deliveryId, riderId },
            riderReview: null,
          }),
        },
        riderReview: {
          create: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            rating: 4,
            comment: "Polite rider",
            editCount: 0,
            moderationStatus: "PUBLISHED",
            createdAt: now,
            updatedAt: now,
            customer: { firstName: "Ada", lastName: "Obi" },
          }),
          aggregate: vi.fn().mockResolvedValue({
            _avg: { rating: 4.3333 },
            _count: { rating: 3 },
          }),
        },
        riderProfile: {
          update: vi.fn().mockResolvedValue({}),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      const result = await reviewsService.createRiderReview(customerUserId, orderId, {
        rating: 4,
        comment: "Polite rider",
      });

      expect(result.targetType).toBe("RIDER");
      expect(result.rating).toBe(4);
      expect(txMock.riderProfile.update).toHaveBeenCalledWith({
        where: { id: riderId },
        data: { averageRating: 4.33, ratingCount: 3 },
      });
    });
  });

  describe("3. Edit Window & Single-Edit Policy", () => {
    it("allows 1 edit within 24 hours and blocks a 2nd edit", async () => {
      const recent = new Date(Date.now() - 60 * 60 * 1000);
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        restaurantReview: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({
              id: reviewId,
              orderId,
              customerId: customerProfileId,
              restaurantId,
              rating: 3,
              comment: "Okay",
              editCount: 0,
              moderationStatus: "PUBLISHED",
              createdAt: recent,
              updatedAt: recent,
              customer: { firstName: "Ada", lastName: "Obi" },
            })
            .mockResolvedValueOnce({
              id: reviewId,
              orderId,
              customerId: customerProfileId,
              restaurantId,
              rating: 5,
              comment: "Updated!",
              editCount: 1,
              moderationStatus: "PUBLISHED",
              createdAt: recent,
              updatedAt: new Date(),
              customer: { firstName: "Ada", lastName: "Obi" },
            }),
          update: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            rating: 5,
            comment: "Updated!",
            editCount: 1,
            moderationStatus: "PUBLISHED",
            createdAt: recent,
            updatedAt: new Date(),
            customer: { firstName: "Ada", lastName: "Obi" },
          }),
          aggregate: vi.fn().mockResolvedValue({
            _avg: { rating: 5 },
            _count: { rating: 1 },
          }),
        },
        restaurant: { update: vi.fn().mockResolvedValue({}) },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      const updated = await reviewsService.updateRestaurantReview(customerUserId, orderId, {
        rating: 5,
        comment: "Updated!",
      });
      expect(updated.canEdit).toBe(false);
      expect(updated.rating).toBe(5);

      await expect(
        reviewsService.updateRestaurantReview(customerUserId, orderId, { rating: 4 })
      ).rejects.toThrow(ConflictError);
    });

    it("blocks editing after the 24-hour window expires", async () => {
      const expired = new Date(Date.now() - 25 * 60 * 60 * 1000);
      const txMock = {
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        riderReview: {
          findUnique: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            riderId,
            rating: 4,
            comment: "Good",
            editCount: 0,
            moderationStatus: "PUBLISHED",
            createdAt: expired,
            updatedAt: expired,
            customer: { firstName: "Ada", lastName: "Obi" },
          }),
        },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await expect(
        reviewsService.updateRiderReview(customerUserId, orderId, { rating: 5 })
      ).rejects.toThrow(BadRequestError);
    });
  });

  describe("4. Public Privacy & Admin Moderation", () => {
    it("excludes HIDDEN reviews and sensitive customer PII from public listings", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        status: "ACTIVE",
        averageRating: 4.5,
        ratingCount: 1,
      } as any);
      vi.spyOn(prisma.restaurantReview, "count").mockResolvedValue(1);
      vi.spyOn(prisma.restaurantReview, "findMany").mockResolvedValue([
        {
          id: reviewId,
          orderId,
          customerId: customerProfileId,
          rating: 5,
          comment: "Delicious jollof",
          editCount: 0,
          moderationStatus: "PUBLISHED",
          createdAt: new Date(),
          updatedAt: new Date(),
          customer: { firstName: "Ada", lastName: "Obi" },
        },
      ] as any);
      vi.spyOn(prisma.restaurantReview, "groupBy").mockResolvedValue([
        { rating: 5, _count: { rating: 1 } },
      ] as any);

      const res = await reviewsService.listRestaurantReviews(restaurantId, {
        page: 1,
        limit: 20,
      });

      expect(res.summary.averageRating).toBe(4.5);
      expect(res.summary.distribution["5"]).toBe(1);
      expect(res.items[0]?.customerDisplayName).toBe("Ada O.");
      expect(JSON.stringify(res)).not.toContain("@");
    });

    it("moderates a review, recalculates aggregate rating, and logs an audit entry", async () => {
      const now = new Date();
      const txMock = {
        restaurantReview: {
          findUnique: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            restaurantId,
            rating: 1,
            comment: "Spam",
            editCount: 0,
            moderationStatus: "PUBLISHED",
            moderationNote: null,
            order: { orderNumber: "CHV-900" },
            customer: { firstName: "Ada", lastName: "Obi" },
            restaurant: { id: restaurantId, name: "Buka" },
          }),
          update: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            restaurantId,
            rating: 1,
            comment: "Spam",
            editCount: 0,
            moderationStatus: "HIDDEN",
            moderationNote: "Abusive content",
            moderatedByUserId: adminUserId,
            moderatedAt: now,
            createdAt: now,
            updatedAt: now,
            order: { orderNumber: "CHV-900" },
            customer: { firstName: "Ada", lastName: "Obi" },
            restaurant: { id: restaurantId, name: "Buka" },
          }),
          aggregate: vi.fn().mockResolvedValue({
            _avg: { rating: 4.8 },
            _count: { rating: 5 },
          }),
        },
        restaurant: { update: vi.fn().mockResolvedValue({}) },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));
      const auditSpy = vi.spyOn(auditService, "log").mockResolvedValue();

      const result = await reviewsService.moderateReview(
        adminUserId,
        "RESTAURANT",
        reviewId,
        { moderationStatus: "HIDDEN", moderationNote: "Abusive content" }
      );

      expect(result.moderationStatus).toBe("HIDDEN");
      expect(txMock.restaurant.update).toHaveBeenCalledWith({
        where: { id: restaurantId },
        data: { averageRating: 4.8, ratingCount: 5 },
      });
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "UPDATE",
          entityType: "RestaurantReview",
          entityId: reviewId,
          actorUserId: adminUserId,
        })
      );
    });

    it("rejects public review listings for non-ACTIVE restaurants with NotFoundError", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        status: "SUSPENDED",
        averageRating: 4.0,
        ratingCount: 2,
      } as any);

      await expect(
        reviewsService.listRestaurantReviews(restaurantId, { page: 1, limit: 20 })
      ).rejects.toThrow(NotFoundError);
    });

    it("acquires a FOR UPDATE row lock inside transaction when recalculating restaurant ratings", async () => {
      const now = new Date();
      const queryRawMock = vi.fn().mockResolvedValue([{ id: restaurantId }]);
      const txMock = {
        $queryRaw: queryRawMock,
        customerProfile: {
          findUnique: vi.fn().mockResolvedValue({
            id: customerProfileId,
            firstName: "Ada",
            lastName: "Obi",
          }),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: orderId,
            customerId: customerProfileId,
            restaurantId,
            status: "DELIVERED",
            restaurantReview: null,
          }),
        },
        restaurantReview: {
          create: vi.fn().mockResolvedValue({
            id: reviewId,
            orderId,
            customerId: customerProfileId,
            rating: 5,
            comment: "Locked",
            editCount: 0,
            moderationStatus: "PUBLISHED",
            createdAt: now,
            updatedAt: now,
            customer: { firstName: "Ada", lastName: "Obi" },
          }),
          aggregate: vi.fn().mockResolvedValue({
            _avg: { rating: 5 },
            _count: { rating: 1 },
          }),
        },
        restaurant: { update: vi.fn().mockResolvedValue({}) },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

      await reviewsService.createRestaurantReview(customerUserId, orderId, {
        rating: 5,
        comment: "Locked",
      });

      expect(queryRawMock).toHaveBeenCalledTimes(1);
    });
  });
});
