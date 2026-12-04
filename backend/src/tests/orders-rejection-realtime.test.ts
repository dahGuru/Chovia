/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import { ordersService } from "../modules/orders/orders.service.js";
import { deliveryService } from "../modules/delivery/delivery.service.js";
import { couponsService } from "../modules/coupons/coupons.service.js";
import { bonusesService } from "../modules/bonuses/bonuses.service.js";
import { outboxDispatcher } from "../jobs/outbox/outbox.dispatcher.js";
import { BadRequestError } from "../common/errors/api-error.js";

describe("P1.2 & P1.4: Order Rejection Restoration & Realtime Outbox Producers", () => {
  const orderId = "11111111-1111-4111-8111-111111111111";
  const restaurantId = "22222222-2222-4222-8222-222222222222";
  const customerUserId = "33333333-3333-4333-8333-333333333333";
  const staffUserId = "44444444-4444-4444-8444-444444444444";
  const riderUserId = "55555555-5555-4555-8555-555555555555";
  const riderId = "66666666-6666-4666-8666-666666666666";
  const deliveryId = "77777777-7777-4777-8777-777777777777";

  const baseOrderRecord = {
    id: orderId,
    orderNumber: "CHV-9001",
    restaurantId,
    customerId: "88888888-8888-4888-8888-888888888888",
    status: "CONFIRMED",
    subtotal: 5000,
    platformFee: 150,
    deliveryFee: 500,
    totalAmount: 5650,
    deliveryAddressText: "Lekki Phase 1",
    deliveryDistanceKm: 3.2,
    bonusAppliedMinor: 50000n,
    customer: { userId: customerUserId },
    restaurant: { id: restaurantId, name: "Buka Express" },
    items: [],
    statusHistory: [],
    payment: { status: "SUCCESS" },
    createdAt: new Date(),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(outboxDispatcher, "dispatchPendingEvents").mockResolvedValue(0);
    vi.spyOn(prisma.restaurantStaffMembership, "findFirst").mockResolvedValue({
      id: "mem-1",
      userId: staffUserId,
      restaurantId,
      status: "ACTIVE",
    } as any);
  });

  it("restores eligible coupon, releases reserved bonus, and queues order.status.updated on rejectOrder", async () => {
    vi.spyOn(prisma.order, "findUnique").mockResolvedValue(baseOrderRecord as any);
    const outboxCreate = vi.fn().mockResolvedValue({});
    const restoreSpy = vi.spyOn(couponsService, "restoreForOrder").mockResolvedValue({} as any);
    const releaseBonusSpy = vi.spyOn(bonusesService, "releaseOrderBonus").mockResolvedValue(undefined as any);

    const txMock = {
      order: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ...baseOrderRecord, status: "REJECTED" }),
      },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
      notification: { create: vi.fn().mockResolvedValue({}) },
      couponRedemption: { findUnique: vi.fn().mockResolvedValue({ status: "APPLIED" }) },
      bonusTransaction: { findMany: vi.fn().mockResolvedValue([]) },
      outboxEvent: { create: outboxCreate },
    };

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

    const result = await ordersService.rejectOrder(staffUserId, "RESTAURANT_STAFF", orderId, {
      reason: "Out of stock",
    });

    expect(result.status).toBe("REJECTED");
    expect(restoreSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId,
        triggerType: "QUALIFYING_CANCELLATION",
        idempotencyKey: `reject-restore:${orderId}`,
      }),
      txMock,
    );
    expect(releaseBonusSpy).toHaveBeenCalledWith(
      txMock,
      expect.objectContaining({
        orderId,
        customerUserId,
        isPaid: true,
      }),
    );
    expect(outboxCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eventType: "REALTIME_EVENT",
          payload: expect.objectContaining({
            event: "order.status.updated",
            data: expect.objectContaining({ orderId, status: "REJECTED" }),
          }),
        }),
      }),
    );
  });

  it("does not restore coupon/bonus or emit outbox events on concurrent/repeated rejection", async () => {
    vi.spyOn(prisma.order, "findUnique").mockResolvedValue(baseOrderRecord as any);
    const outboxCreate = vi.fn();
    const restoreSpy = vi.spyOn(couponsService, "restoreForOrder");
    const releaseBonusSpy = vi.spyOn(bonusesService, "releaseOrderBonus");

    const txMock = {
      order: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      outboxEvent: { create: outboxCreate },
    };

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

    await expect(
      ordersService.rejectOrder(staffUserId, "RESTAURANT_STAFF", orderId, {
        reason: "Duplicate reject",
      }),
    ).rejects.toThrow(BadRequestError);

    expect(restoreSpy).not.toHaveBeenCalled();
    expect(releaseBonusSpy).not.toHaveBeenCalled();
    expect(outboxCreate).not.toHaveBeenCalled();
  });

  it("skips coupon restoration if order had no active coupon redemption", async () => {
    vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
      ...baseOrderRecord,
      bonusAppliedMinor: 0n,
    } as any);
    const restoreSpy = vi.spyOn(couponsService, "restoreForOrder");
    const releaseBonusSpy = vi.spyOn(bonusesService, "releaseOrderBonus");

    const txMock = {
      order: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ ...baseOrderRecord, status: "REJECTED" }),
      },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
      notification: { create: vi.fn().mockResolvedValue({}) },
      couponRedemption: { findUnique: vi.fn().mockResolvedValue(null) },
      bonusTransaction: { findMany: vi.fn() },
      outboxEvent: { create: vi.fn().mockResolvedValue({}) },
    };

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

    await ordersService.rejectOrder(staffUserId, "RESTAURANT_STAFF", orderId, {
      reason: "Kitchen closed",
    });

    expect(restoreSpy).not.toHaveBeenCalled();
    expect(releaseBonusSpy).not.toHaveBeenCalled();
  });

  it("emits REALTIME_EVENT outbox records for delivery.assigned and delivery.status.updated", async () => {
    vi.spyOn(prisma.riderProfile, "findUnique").mockResolvedValue({
      id: riderId,
      userId: riderUserId,
      firstName: "Emeka",
      lastName: "Obi",
      status: "ACTIVE",
      isOnline: true,
      isAvailable: true,
      lastLatitude: 6.45,
      lastLongitude: 3.45,
      lastLocationUpdatedAt: new Date(),
      kycApplication: { status: "APPROVED" },
      deliveries: [],
    } as any);
    vi.spyOn(prisma.delivery, "findUnique").mockResolvedValue({
      id: deliveryId,
      orderId,
      riderId: null,
      status: "READY",
      order: { id: orderId, orderNumber: "CHV-9001", status: "READY", restaurantId },
    } as any);

    const outboxCreate = vi.fn().mockResolvedValue({});
    const txMock = {
      riderProfile: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn() },
      delivery: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: deliveryId,
          orderId,
          riderEarnings: 500,
          status: "ASSIGNED",
          createdAt: new Date(),
          order: {
            orderNumber: "CHV-9001",
            restaurantId,
            deliveryAddressText: "Lekki",
            restaurant: { name: "Buka", address: "VI" },
          },
        }),
      },
      deliveryAssignmentEvent: { create: vi.fn().mockResolvedValue({}) },
      orderStatusHistory: { create: vi.fn().mockResolvedValue({}) },
      order: { update: vi.fn().mockResolvedValue({}) },
      outboxEvent: { create: outboxCreate },
    };

    vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) => cb(txMock));

    await deliveryService.acceptDelivery(riderUserId, deliveryId);

    const events = outboxCreate.mock.calls.map((c) => c[0].data.payload.event);
    expect(events).toContain("delivery.assigned");
    expect(events).toContain("order.status.updated");
  });
});
