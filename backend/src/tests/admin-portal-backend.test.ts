/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { prisma } from "../database/prisma.js";
import { adminService } from "../modules/admin/admin.service.js";
import { ordersService } from "../modules/orders/orders.service.js";
import { updateRestaurantStatusSchema, updateRiderStatusByAdminSchema } from "../modules/admin/dto/admin.dto.js";
import { outboxDispatcher } from "../jobs/outbox/outbox.dispatcher.js";
import { BadRequestError, ConflictError, ForbiddenError } from "../common/errors/api-error.js";

describe("Admin Portal Backend Extensions & Security (Subphase C1)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(outboxDispatcher, "dispatchPendingEvents").mockResolvedValue(0);
  });

  const adminId = "11111111-1111-4111-8111-111111111111";
  const targetUserId = "22222222-2222-4222-8222-222222222222";
  const restaurantId = "33333333-3333-4333-8333-333333333333";
  const riderId = "44444444-4444-4444-8444-444444444444";

  describe("1. Admin Authorization & Live DB Status Enforcement", () => {
    it("rejects CUSTOMER, RESTAURANT_STAFF, and RIDER on /admin and /payments/refund with 403", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        for (const role of ["CUSTOMER", "RESTAURANT_STAFF", "RIDER"] as const) {
          const token = app.jwt.sign({
            id: targetUserId,
            email: `${role.toLowerCase()}@chovia.app`,
            role,
            status: "ACTIVE",
          });

          const resMetrics = await app.inject({
            method: "GET",
            url: "/api/v1/admin/metrics",
            headers: { authorization: `Bearer ${token}` },
          });
          expect(resMetrics.statusCode).toBe(403);

          const resRefund = await app.inject({
            method: "POST",
            url: "/api/v1/payments/refund",
            headers: { authorization: `Bearer ${token}` },
            payload: { orderId: restaurantId },
          });
          expect(resRefund.statusCode).toBe(403);
        }
      } finally {
        await app.close();
      }
    });

    it("blocks a SUSPENDED or DEACTIVATED admin in PostgreSQL even with an unexpired ACTIVE JWT", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        const staleActiveJwt = app.jwt.sign({
          id: adminId,
          email: "admin@chovia.app",
          role: "ADMIN",
          status: "ACTIVE",
        });

        vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
          role: "ADMIN",
          status: "SUSPENDED",
        } as any);

        const suspendedRes = await app.inject({
          method: "GET",
          url: "/api/v1/admin/overview",
          headers: { authorization: `Bearer ${staleActiveJwt}` },
        });
        expect(suspendedRes.statusCode).toBe(403);

        vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
          role: "ADMIN",
          status: "DEACTIVATED",
        } as any);

        const deactivatedRes = await app.inject({
          method: "GET",
          url: "/api/v1/admin/restaurants",
          headers: { authorization: `Bearer ${staleActiveJwt}` },
        });
        expect(deactivatedRes.statusCode).toBe(403);
      } finally {
        await app.close();
      }
    });
  });

  describe("2. Restaurant Approval, Rider KYC Guard & User Status Governance", () => {
    it("requires a reason when rejecting or suspending a restaurant or rider", () => {
      expect(
        updateRestaurantStatusSchema.safeParse({ status: "REJECTED" }).success
      ).toBe(false);
      expect(
        updateRestaurantStatusSchema.safeParse({ status: "SUSPENDED", reason: "No" }).success
      ).toBe(false);
      expect(
        updateRestaurantStatusSchema.safeParse({
          status: "REJECTED",
          reason: "Invalid kitchen address",
        }).success
      ).toBe(true);

      expect(
        updateRiderStatusByAdminSchema.safeParse({ status: "SUSPENDED" }).success
      ).toBe(false);
    });

    it("writes AuditLog before/after snapshots and staff notifications when updating restaurant status", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        name: "Buka Express",
        status: "PENDING_APPROVAL",
        availability: "CLOSED",
      } as any);

      const auditCreate = vi.fn().mockResolvedValue({});
      const notifCreateMany = vi.fn().mockResolvedValue({ count: 1 });

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          restaurant: {
            update: vi.fn().mockResolvedValue({
              id: restaurantId,
              name: "Buka Express",
              status: "ACTIVE",
              availability: "OPEN",
            }),
          },
          auditLog: { create: auditCreate },
          restaurantStaffMembership: {
            findMany: vi.fn().mockResolvedValue([{ userId: targetUserId }]),
          },
          notification: { createMany: notifCreateMany },
        })
      );

      const res = await adminService.updateRestaurantStatus(adminId, restaurantId, {
        status: "ACTIVE",
      });
      expect(res.status).toBe("ACTIVE");
      expect(auditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: adminId,
            action: "APPROVE",
            entityType: "Restaurant",
            entityId: restaurantId,
            before: { status: "PENDING_APPROVAL", availability: "CLOSED" },
            after: { status: "ACTIVE", availability: "OPEN" },
          }),
        })
      );
      expect(notifCreateMany).toHaveBeenCalledTimes(1);
    });

    it("prevents activating a rider whose KYC is not APPROVED", async () => {
      vi.spyOn(prisma.riderProfile, "findUnique").mockResolvedValue({
        id: riderId,
        userId: targetUserId,
        status: "PENDING",
        kycApplication: { status: "UNDER_REVIEW" },
      } as any);

      await expect(
        adminService.updateRiderStatus(adminId, riderId, { status: "ACTIVE" })
      ).rejects.toThrow(BadRequestError);
    });

    it("prevents admin self-suspension and revokes refresh tokens when suspending another user", async () => {
      await expect(
        adminService.updateUserStatus(adminId, adminId, {
          status: "SUSPENDED",
          reason: "Self test",
        })
      ).rejects.toThrow(ForbiddenError);

      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: targetUserId,
        role: "RIDER",
        status: "ACTIVE",
        riderProfile: { id: riderId },
      } as any);

      const refreshUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
      const riderUpdate = vi.fn().mockResolvedValue({});
      const auditCreate = vi.fn().mockResolvedValue({});

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          user: { update: vi.fn().mockResolvedValue({ id: targetUserId, role: "RIDER", status: "SUSPENDED" }) },
          refreshToken: { updateMany: refreshUpdateMany },
          riderProfile: { update: riderUpdate },
          auditLog: { create: auditCreate },
        })
      );

      const result = await adminService.updateUserStatus(adminId, targetUserId, {
        status: "SUSPENDED",
        reason: "Policy violation",
      });

      expect(result.status).toBe("SUSPENDED");
      expect(refreshUpdateMany).toHaveBeenCalledTimes(1);
      expect(riderUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: riderId },
          data: { status: "SUSPENDED", isOnline: false, isAvailable: false },
        })
      );
      expect(auditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "SUSPEND",
            entityType: "User",
            entityId: targetUserId,
          }),
        })
      );
    });
  });

  describe("3. Taxonomy Management, Order Audit & Read-Only Pricing", () => {
    it("creates global categories with auto-slug, detects conflicts, and logs AuditLog", async () => {
      const now = new Date();
      vi.spyOn(prisma.globalCategory, "findFirst").mockResolvedValueOnce({ id: "dup" } as any);

      await expect(
        adminService.createGlobalCategory(adminId, {
          name: "Swallow",
          kind: "FOOD",
          sortOrder: 1,
          isActive: true,
        })
      ).rejects.toThrow(ConflictError);

      vi.spyOn(prisma.globalCategory, "findFirst").mockResolvedValueOnce(null);
      const auditCreate = vi.fn().mockResolvedValue({});
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          globalCategory: {
            create: vi.fn().mockResolvedValue({
              id: "cat-1",
              name: "Smoothies",
              slug: "drink-smoothies",
              kind: "DRINK",
              description: null,
              imageUrl: null,
              sortOrder: 2,
              isActive: true,
              createdAt: now,
            }),
          },
          auditLog: { create: auditCreate },
        })
      );

      const created = await adminService.createGlobalCategory(adminId, {
        name: "Smoothies",
        kind: "DRINK",
        sortOrder: 2,
        isActive: true,
      });

      expect(created.slug).toBe("drink-smoothies");
      expect(auditCreate).toHaveBeenCalledTimes(1);
    });

    it("records AuditLog on ADMIN order cancellation and enforces pre-preparation constraint", async () => {
      const orderId = "55555555-5555-4555-8555-555555555555";
      vi.spyOn(prisma.order, "findUnique").mockResolvedValueOnce({
        id: orderId,
        orderNumber: "CHV-500",
        restaurantId,
        status: "PREPARING",
      } as any);

      await expect(
        ordersService.cancelOrder(adminId, "ADMIN", orderId, { reason: "Too late" })
      ).rejects.toThrow(BadRequestError);

      const now = new Date();
      vi.spyOn(prisma.order, "findUnique").mockResolvedValueOnce({
        id: orderId,
        orderNumber: "CHV-501",
        restaurantId,
        status: "CONFIRMED",
      } as any);

      const auditCreate = vi.fn().mockResolvedValue({});
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
          order: {
            update: vi.fn().mockResolvedValue({
              id: orderId,
              orderNumber: "CHV-501",
              restaurantId,
              customerId: targetUserId,
              status: "CANCELLED",
              subtotal: "2000.00",
              deliveryFee: "500.00",
              totalAmount: "2600.00",
              deliveryAddressText: "Lekki",
              createdAt: now,
              items: [],
              restaurant: { name: "Test" },
              payment: null,
              statusHistory: [],
            }),
          },
          restaurantStaffMembership: { findMany: vi.fn().mockResolvedValue([]) },
          notification: { createMany: vi.fn() },
          auditLog: { create: auditCreate },
        })
      );

      await ordersService.cancelOrder(adminId, "ADMIN", orderId, {
        reason: "Customer requested via support",
      });
      expect(auditCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            actorUserId: adminId,
            action: "CANCEL",
            entityType: "Order",
            entityId: orderId,
          }),
        })
      );
    });

    it("serves read-only pricing configurations without mutating financial formulas", async () => {
      const now = new Date();
      vi.spyOn(prisma.commissionConfig, "findMany").mockResolvedValue([
        {
          id: "cc-1",
          type: "RESTAURANT",
          amount: "15.00",
          status: "ACTIVE",
          effectiveFrom: now,
          effectiveTo: null,
        },
      ] as any);
      vi.spyOn(prisma.deliveryPricingConfig, "findMany").mockResolvedValue([
        {
          id: "dp-1",
          name: "Lagos Standard",
          baseFee: "500.00",
          perKmFee: "100.00",
          minimumFee: "500.00",
          maximumFee: "2500.00",
          status: "ACTIVE",
          effectiveFrom: now,
          effectiveTo: null,
        },
      ] as any);

      const configs = await adminService.getPricingConfigsReadOnly();
      expect(configs.readOnly).toBe(true);
      expect(configs.activeFormula.restaurantCommissionPercent).toBe(15);
      expect(configs.activeFormula.deliveryCommissionPercent).toBe(20);
      expect(configs.deliveryPricing[0]?.baseFeeMinor).toBe(50000);
    });
  });
});
