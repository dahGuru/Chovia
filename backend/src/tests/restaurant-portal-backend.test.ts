/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { prisma } from "../database/prisma.js";
import { restaurantsService } from "../modules/restaurants/restaurants.service.js";
import { menuService } from "../modules/menu/menu.service.js";
import { restaurantStaffService } from "../modules/restaurant-staff/restaurant-staff.service.js";
import { taxonomyService } from "../modules/taxonomy/taxonomy.service.js";
import { ordersService } from "../modules/orders/orders.service.js";
import { paymentsService } from "../modules/payments/payments.service.js";
import { ledgerService } from "../modules/ledger/ledger.service.js";
import { outboxDispatcher } from "../jobs/outbox/outbox.dispatcher.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../common/errors/api-error.js";

describe("Restaurant Portal Backend Extensions (Subphase B1)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(outboxDispatcher, "dispatchPendingEvents").mockResolvedValue(0);
  });

  const restaurantId = "11111111-1111-4111-8111-111111111111";
  const otherRestaurantId = "22222222-2222-4222-8222-222222222222";
  const staffUserId = "33333333-3333-4333-8333-333333333333";

  describe("1. Auth Guard User Status & Availability Guards", () => {
    it("blocks SUSPENDED restaurant staff at requireRestaurantStaff route boundary", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        const suspendedToken = app.jwt.sign({
          id: staffUserId,
          email: "staff@chovia.app",
          role: "RESTAURANT_STAFF",
          status: "SUSPENDED",
        });

        const res = await app.inject({
          method: "GET",
          url: "/api/v1/restaurants/mine",
          headers: { authorization: `Bearer ${suspendedToken}` },
        });
        expect(res.statusCode).toBe(403);
      } finally {
        await app.close();
      }
    });

    it("prevents opening a PENDING_APPROVAL restaurant and blocks non-admin SUSPENDED", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        status: "PENDING_APPROVAL",
        availability: "CLOSED",
        manualClosure: false,
      } as any);

      await expect(
        restaurantsService.updateAvailability(restaurantId, "RESTAURANT_STAFF", {
          availability: "OPEN",
        }),
      ).rejects.toThrow(BadRequestError);

      await expect(
        restaurantsService.updateAvailability(restaurantId, "RESTAURANT_STAFF", {
          availability: "SUSPENDED",
        }),
      ).rejects.toThrow(ForbiddenError);
    });

    it("allows staff to set ACTIVE restaurant OPEN", async () => {
      const now = new Date();
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        status: "ACTIVE",
        availability: "CLOSED",
        manualClosure: false,
      } as any);
      vi.spyOn(prisma.restaurant, "update").mockResolvedValue({
        id: restaurantId,
        name: "Buka Kitchen",
        slug: "buka-kitchen",
        description: null,
        address: "12 Marina",
        latitude: 6.45,
        longitude: 3.39,
        phone: "+2348012345678",
        email: "buka@chovia.app",
        status: "ACTIVE",
        availability: "OPEN",
        manualClosure: false,
        deliveryRadiusKm: 5,
        estimatedPrepTimeMin: 20,
        logoUrl: null,
        coverImageUrl: null,
        rejectionReason: null,
        cuisines: [],
        operatingHours: [],
        createdAt: now,
        updatedAt: now,
      } as any);

      const updated = await restaurantsService.updateAvailability(
        restaurantId,
        "RESTAURANT_STAFF",
        {
          availability: "OPEN",
          manualClosure: false,
        },
      );

      expect(updated.availability).toBe("OPEN");
    });
  });

  describe("2. Operating Hours & Metrics", () => {
    it("returns 7 normalized days from getOperatingHours and saves via upsertOperatingHours", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({ id: restaurantId } as any);
      vi.spyOn(prisma.operatingHours, "findMany").mockResolvedValue([
        {
          id: "oh-1",
          restaurantId,
          dayOfWeek: "MONDAY",
          isClosed: true,
          openTime: null,
          closeTime: null,
        },
      ] as any);

      const hours = await restaurantsService.getOperatingHours(restaurantId);
      expect(hours).toHaveLength(7);
      expect(hours[0]).toEqual({
        dayOfWeek: "MONDAY",
        isClosed: true,
        openTime: null,
        closeTime: null,
      });
      expect(hours[1]).toEqual({
        dayOfWeek: "TUESDAY",
        isClosed: false,
        openTime: "08:00",
        closeTime: "21:00",
      });

      const upsertMock = vi.fn().mockResolvedValue({});
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({ operatingHours: { upsert: upsertMock } }),
      );

      await restaurantsService.upsertOperatingHours(restaurantId, {
        hours: [
          { dayOfWeek: "MONDAY", isClosed: true, openTime: null, closeTime: null },
          { dayOfWeek: "TUESDAY", isClosed: false, openTime: "09:00", closeTime: "22:00" },
        ],
      });
      expect(upsertMock).toHaveBeenCalledTimes(2);
    });

    it("computes restaurant dashboard metrics and financial summary with disclaimer", async () => {
      const today = new Date();
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        name: "Buka Kitchen",
        status: "ACTIVE",
        availability: "OPEN",
      } as any);
      vi.spyOn(prisma.order, "groupBy").mockResolvedValue([
        { status: "CONFIRMED", _count: { _all: 2 } },
        { status: "PREPARING", _count: { _all: 1 } },
        { status: "DELIVERED", _count: { _all: 3 } },
      ] as any);
      vi.spyOn(prisma.order, "findMany")
        .mockResolvedValueOnce([{ subtotal: "5000.00", status: "DELIVERED" }] as any)
        .mockResolvedValueOnce([{ subtotal: "5000.00", createdAt: today }] as any);
      vi.spyOn(prisma.order, "aggregate").mockResolvedValue({
        _sum: { subtotal: "12000.00", restaurantCommission: "1800.00" },
        _count: { _all: 3 },
      } as any);
      vi.spyOn(prisma.refund, "aggregate").mockResolvedValue({
        _sum: { amount: "500.00" },
      } as any);

      const metrics = await restaurantsService.getMetrics(restaurantId);
      expect(metrics.todayOrdersCount).toBe(1);
      expect(metrics.todayGrossRevenueMinor).toBe(500000);
      expect(metrics.countsByStatus.confirmed).toBe(2);
      expect(metrics.countsByStatus.preparing).toBe(1);
      expect(metrics.countsByStatus.delivered).toBe(3);
      expect(metrics.financialSummary.grossSubtotalMinor).toBe(1200000);
      expect(metrics.financialSummary.totalCommissionMinor).toBe(180000);
      expect(metrics.financialSummary.estimatedNetAfterCommissionMinor).toBe(1020000);
      expect(metrics.financialSummary.totalRefundedMinor).toBe(50000);
      expect(metrics.financialSummary.disclaimer).toContain(
        "Does not represent confirmed bank payout settlements",
      );
      expect(metrics.dailyTrend).toHaveLength(7);
    });
  });

  describe("3. Menu Global Category & Cross-Restaurant Guards", () => {
    const catId = "44444444-4444-4444-8444-444444444444";
    const foreignCatId = "55555555-5555-4555-8555-555555555555";
    const itemId = "66666666-6666-4666-8666-666666666666";
    const globalCatId = "77777777-7777-4777-8777-777777777777";

    it("rejects inactive or missing globalCategoryId on createMenuItem", async () => {
      vi.spyOn(prisma.menuCategory, "findUnique").mockResolvedValue({
        id: catId,
        restaurantId,
        isArchived: false,
      } as any);
      vi.spyOn(prisma.globalCategory, "findUnique").mockResolvedValue({
        id: globalCatId,
        isActive: false,
      } as any);

      await expect(
        menuService.createMenuItem(restaurantId, {
          categoryId: catId,
          globalCategoryId: globalCatId,
          name: "Jollof Rice",
          priceMinor: 350000,
          maxQuantity: 10,
          availability: "AVAILABLE",
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("prevents moving a menu item into another restaurant's category", async () => {
      vi.spyOn(prisma.menuItem, "findUnique").mockResolvedValue({
        id: itemId,
        categoryId: catId,
        category: { id: catId, restaurantId },
      } as any);
      vi.spyOn(prisma.menuCategory, "findUnique").mockResolvedValue({
        id: foreignCatId,
        restaurantId: otherRestaurantId,
        isArchived: false,
      } as any);

      await expect(
        menuService.updateMenuItem(restaurantId, itemId, {
          categoryId: foreignCatId,
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe("4. Staff Invitations & Last-Member Protection", () => {
    it("lists invitations with derived status and revokes pending invites", async () => {
      const now = Date.now();
      vi.spyOn(prisma.staffInvitation, "findMany").mockResolvedValue([
        {
          id: "inv-1",
          email: "pending@chovia.app",
          restaurantId,
          role: "RESTAURANT_STAFF",
          expiresAt: new Date(now + 60_000),
          acceptedAt: null,
          revokedAt: null,
          createdAt: new Date(now),
        },
        {
          id: "inv-2",
          email: "expired@chovia.app",
          restaurantId,
          role: "RESTAURANT_STAFF",
          expiresAt: new Date(now - 60_000),
          acceptedAt: null,
          revokedAt: null,
          createdAt: new Date(now),
        },
        {
          id: "inv-3",
          email: "accepted@chovia.app",
          restaurantId,
          role: "RESTAURANT_STAFF",
          expiresAt: new Date(now + 60_000),
          acceptedAt: new Date(now),
          revokedAt: null,
          createdAt: new Date(now),
        },
      ] as any);

      const list = await restaurantStaffService.listInvitations(restaurantId);
      expect(list.map((i) => i.status)).toEqual(["PENDING", "EXPIRED", "ACCEPTED"]);

      vi.spyOn(prisma.staffInvitation, "findUnique").mockResolvedValue({
        id: "inv-3",
        restaurantId,
        acceptedAt: new Date(now),
        revokedAt: null,
      } as any);
      await expect(restaurantStaffService.revokeInvitation(restaurantId, "inv-3")).rejects.toThrow(
        BadRequestError,
      );

      vi.spyOn(prisma.staffInvitation, "findUnique").mockResolvedValue({
        id: "inv-1",
        restaurantId,
        acceptedAt: null,
        revokedAt: null,
      } as any);
      const updateSpy = vi.spyOn(prisma.staffInvitation, "update").mockResolvedValue({} as any);
      const revoked = await restaurantStaffService.revokeInvitation(restaurantId, "inv-1");
      expect(revoked.success).toBe(true);
      expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    it("prevents removing the last active staff member of a restaurant", async () => {
      vi.spyOn(prisma.restaurantStaffMembership, "findUnique").mockResolvedValue({
        id: "mem-1",
        restaurantId,
        userId: staffUserId,
        status: "ACTIVE",
      } as any);
      vi.spyOn(prisma.restaurantStaffMembership, "count").mockResolvedValue(1);

      await expect(restaurantStaffService.revokeMembership(restaurantId, "mem-1")).rejects.toThrow(
        BadRequestError,
      );
    });
  });

  describe("5. Public Taxonomy Endpoints & Staff Notifications", () => {
    it("serves active cuisines and global categories via HTTP routes", async () => {
      const now = new Date();
      const cuisineId = "aaaaaaaa-1111-4111-8111-111111111111";
      const globalCatId = "bbbbbbbb-2222-4222-8222-222222222222";

      vi.spyOn(prisma.cuisineCategory, "findMany").mockResolvedValue([
        { id: cuisineId, name: "Nigerian", imageUrl: null, isActive: true, createdAt: now },
      ] as any);
      vi.spyOn(prisma.globalCategory, "findMany").mockResolvedValue([
        {
          id: globalCatId,
          name: "Rice",
          slug: "rice",
          kind: "FOOD",
          description: null,
          imageUrl: null,
          sortOrder: 1,
          isActive: true,
          createdAt: now,
        },
      ] as any);

      const directCuisines = await taxonomyService.listActiveCuisines();
      expect(directCuisines).toHaveLength(1);

      const app = await buildApp();
      await app.ready();
      try {
        const cuisinesRes = await app.inject({ method: "GET", url: "/api/v1/cuisines" });
        expect(cuisinesRes.statusCode).toBe(200);
        expect(cuisinesRes.json()).toHaveLength(1);

        const categoriesRes = await app.inject({
          method: "GET",
          url: "/api/v1/categories?kind=FOOD",
        });
        expect(categoriesRes.statusCode).toBe(200);
        expect(categoriesRes.json()[0].kind).toBe("FOOD");
      } finally {
        await app.close();
      }
    });

    it("notifies active restaurant staff on customer cancellation and payment confirmation", async () => {
      const orderId = "88888888-8888-4888-8888-888888888888";
      const customerId = "99999999-9999-4999-8999-999999999999";
      const customerUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
      const now = new Date();

      vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
        id: orderId,
        orderNumber: "CHV-900",
        customerId,
        restaurantId,
        status: "CONFIRMED",
      } as any);
      vi.spyOn(prisma.customerProfile, "findUnique").mockResolvedValue({ id: customerId } as any);

      const createManyNotifs = vi.fn().mockResolvedValue({ count: 1 });
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
          order: {
            update: vi.fn().mockResolvedValue({
              id: orderId,
              orderNumber: "CHV-900",
              restaurantId,
              customerId,
              status: "CANCELLED",
              subtotal: "1000.00",
              deliveryFee: "500.00",
              totalAmount: "1500.00",
              deliveryAddressText: "12 Marina St",
              deliveryDistanceKm: 2,
              cancelledReason: "Changed mind",
              createdAt: now,
              items: [],
              restaurant: { name: "Buka Kitchen" },
              payment: null,
              statusHistory: [],
            }),
          },
          restaurantStaffMembership: {
            findMany: vi.fn().mockResolvedValue([{ userId: staffUserId }]),
          },
          notification: {
            createMany: createManyNotifs,
          },
        }),
      );

      await ordersService.cancelOrder(customerUserId, "CUSTOMER", orderId, {
        reason: "Changed mind",
      });
      expect(createManyNotifs).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              userId: staffUserId,
              type: "ORDER_CANCELLED",
            }),
          ],
        }),
      );

      // Verify NEW_ORDER notification in processPaymentSuccess
      const payCreateManyNotifs = vi.fn().mockResolvedValue({ count: 1 });
      vi.spyOn(ledgerService, "post").mockResolvedValue({ id: "ledger-test", status: "POSTED" });
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          payment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
          order: {
            findUnique: vi.fn().mockResolvedValue({
              id: orderId,
              orderNumber: "CHV-901",
              restaurantId,
              status: "PENDING_PAYMENT",
              totalAmount: "6000.00",
              subtotal: "5500.00",
              platformFee: "0.00",
              deliveryFee: "500.00",
              restaurantCommission: "500.00",
              deliveryCommission: "100.00",
              deliveryDistanceKm: 2,
              customer: { userId: customerUserId },
              refunds: [],
            }),
            update: vi.fn().mockResolvedValue({}),
          },
          orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
          delivery: { upsert: vi.fn().mockResolvedValue({}) },
          outboxEvent: { create: vi.fn().mockResolvedValue({}) },
          restaurantStaffMembership: {
            findMany: vi.fn().mockResolvedValue([{ userId: staffUserId }]),
          },
          notification: {
            createMany: payCreateManyNotifs,
          },
        }),
      );

      await (paymentsService as any).processPaymentSuccess("pay-1", orderId, {
        amountMinor: 500000,
        transactionId: "tx-1",
      });
      expect(payCreateManyNotifs).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [
            expect.objectContaining({
              userId: staffUserId,
              type: "NEW_ORDER",
            }),
          ],
        }),
      );
    });
  });
});
