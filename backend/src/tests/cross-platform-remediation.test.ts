/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { prisma } from "../database/prisma.js";
import { env } from "../config/env.js";
import {
  __setCustomerPlatformFeeEnabledForTest,
  calculatePlatformFee,
  calculateRestaurantCommission,
  calculateDeliveryCommission,
  calculateRiderEarnings,
} from "../utils/money.js";
import { cartService } from "../modules/cart/cart.service.js";
import { ordersService, serializeOrder } from "../modules/orders/orders.service.js";
import { paymentsService } from "../modules/payments/payments.service.js";
import { paystackService } from "../integrations/paystack/paystack.service.js";
import {
  assertNigerianCoordinates,
  googleMapsService,
  NIGERIA_BOUNDS,
} from "../integrations/google-maps/google-maps.service.js";
import { addressesService } from "../modules/addresses/addresses.service.js";
import { deliveryService } from "../modules/delivery/delivery.service.js";
import { usersService } from "../modules/users/users.service.js";
import { cloudinaryService } from "../integrations/cloudinary/cloudinary.service.js";
import { restaurantsService } from "../modules/restaurants/restaurants.service.js";
import { restaurantStaffService } from "../modules/restaurant-staff/restaurant-staff.service.js";
import { adminService } from "../modules/admin/admin.service.js";
import { resendService } from "../integrations/resend/resend.service.js";
import { hashPassword } from "../utils/password.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "../common/errors/api-error.js";

describe("CHOVIA Cross-Platform Remediation Verification Suite", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __setCustomerPlatformFeeEnabledForTest(null);
  });

  afterEach(() => {
    __setCustomerPlatformFeeEnabledForTest(null);
  });

  describe("Requirement A — Financial Breakdown, Single Platform-Fee Switch & Snapshots", () => {
    const customerUserId = "10000000-0000-4000-8000-000000000001";
    const customerProfileId = "10000000-0000-4000-8000-000000000002";
    const cartId = "50000000-0000-4000-8000-000000000001";
    const restaurantId = "20000000-0000-4000-8000-000000000001";
    const addressId = "30000000-0000-4000-8000-000000000001";
    const menuItemColaId = "40000000-0000-4000-8000-000000000001";
    const menuItemJollofId = "40000000-0000-4000-8000-000000000002";

    function mockVerifiedOrderFlow(capturedCreateData: any[]) {
      vi.spyOn(prisma.customerProfile, "findUnique").mockResolvedValue({
        id: customerProfileId,
        userId: customerUserId,
        cart: {
          id: cartId,
          restaurantId,
        },
      } as any);

      vi.spyOn(prisma.cart, "findUnique").mockResolvedValue({
        id: cartId,
        customerId: customerProfileId,
        restaurantId,
        items: [
          {
            id: "51000000-0000-4000-8000-000000000001",
            menuItemId: menuItemColaId,
            quantity: 3,
            menuItem: {
              id: menuItemColaId,
              name: "Coca Cola 50cl",
              price: 700,
              imageUrl: null,
              maxQuantity: 20,
              availability: "AVAILABLE",
              isArchived: false,
            },
          },
          {
            id: "51000000-0000-4000-8000-000000000002",
            menuItemId: menuItemJollofId,
            quantity: 1,
            menuItem: {
              id: menuItemJollofId,
              name: "Smoky Party Jollof & Grilled Chicken",
              price: 5500,
              imageUrl: null,
              maxQuantity: 20,
              availability: "AVAILABLE",
              isArchived: false,
            },
          },
        ],
      } as any);

      vi.spyOn(prisma.cartItem, "findMany").mockResolvedValue([
        {
          id: "51000000-0000-4000-8000-000000000001",
          menuItemId: menuItemColaId,
          quantity: 3,
          menuItem: {
            id: menuItemColaId,
            name: "Coca Cola 50cl",
            price: 700,
            imageUrl: null,
            maxQuantity: 20,
            availability: "AVAILABLE",
          },
        },
        {
          id: "51000000-0000-4000-8000-000000000002",
          menuItemId: menuItemJollofId,
          quantity: 1,
          menuItem: {
            id: menuItemJollofId,
            name: "Smoky Party Jollof & Grilled Chicken",
            price: 5500,
            imageUrl: null,
            maxQuantity: 20,
            availability: "AVAILABLE",
          },
        },
      ] as any);

      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        name: "Buka Kitchen",
        status: "ACTIVE",
        availability: "OPEN",
        latitude: 6.4281,
        longitude: 3.4219,
        maxDeliveryDistanceKm: 10,
        operatingHours: [],
      } as any);

      vi.spyOn(prisma.address, "findUnique").mockResolvedValue({
        id: addressId,
        customerId: customerProfileId,
        addressText: "14 Adeola Odeku, VI, Lagos",
        latitude: 6.4281,
        longitude: 3.4219,
      } as any);

      vi.spyOn(prisma.address, "findFirst").mockResolvedValue({
        latitude: 6.4281,
        longitude: 3.4219,
      } as any);

      vi.spyOn(prisma.order, "findUnique").mockResolvedValue(null);

      vi.spyOn(googleMapsService, "calculateRoute").mockResolvedValue({
        distanceKm: 1.5, // Base ₦500 delivery fee
        durationMinutes: 12,
        distanceSource: "HAVERSINE_APPROXIMATION",
      });

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          $queryRaw: vi.fn(async () => []),
          order: {
            findUnique: vi.fn().mockResolvedValue(null),
            create: vi.fn().mockImplementation(async ({ data }: any) => {
              capturedCreateData.push(data);
              return {
                id: "60000000-0000-4000-8000-000000000001",
                orderNumber: data.orderNumber,
                customerId: data.customerId,
                restaurantId: data.restaurantId,
                status: "PENDING",
                subtotal: data.subtotal,
                platformFee: data.platformFee,
                deliveryFee: data.deliveryFee,
                totalAmount: data.totalAmount,
                restaurantCommission: data.restaurantCommission,
                deliveryAddressText: data.deliveryAddressText,
                deliveryDistanceKm: data.deliveryDistanceKm,
                createdAt: new Date("2026-11-28T10:00:00.000Z"),
                updatedAt: new Date("2026-11-28T10:00:00.000Z"),
                restaurant: { id: restaurantId, name: "Buka Kitchen" },
                items: data.items.create,
                statusHistory: [
                  {
                    id: "h-1",
                    fromStatus: null,
                    toStatus: "PENDING",
                    reason: "Placed",
                    createdAt: new Date(),
                  },
                ],
                payment: { id: "pay-1", status: "PENDING" },
                delivery: {
                  choviaCommission: 100,
                  riderEarnings: 400,
                  status: "PENDING_ASSIGNMENT",
                },
              };
            }),
          },
          cartItem: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
          cart: { update: vi.fn().mockResolvedValue({}) },
          delivery: { create: vi.fn().mockResolvedValue({}) },
          payment: {
            create: vi.fn().mockResolvedValue({}),
            upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => ({
              id: "pay-1",
              ...create,
            })),
          },
          paymentAttempt: {
            count: vi.fn().mockResolvedValue(0),
            create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
              id: "attempt-1",
              ...data,
            })),
          },
          commissionConfig: {
            findFirst: vi.fn().mockResolvedValue(null),
          },
        };
        return callback(tx);
      });
    }

    it("disabled state (false): Cart, Checkout, Order Snapshot, and Paystack init charge exactly ₦8,100 (₦0 platform fee)", async () => {
      __setCustomerPlatformFeeEnabledForTest(false);
      const captured: any[] = [];
      mockVerifiedOrderFlow(captured);
      vi.spyOn(prisma.paymentAttempt, "update").mockResolvedValue({} as any);

      const cartQuote = await cartService.getCart(customerUserId, addressId);
      expect(cartQuote.pricing.subtotalMinor).toBe(760_000);
      expect(cartQuote.pricing.platformFeeMinor).toBe(0);
      expect(cartQuote.pricing.deliveryFeeMinor).toBe(50_000);
      expect(cartQuote.pricing.totalMinor).toBe(810_000);

      const order = await ordersService.checkout(customerUserId, {
        addressId,
        idempotencyKey: "idem-disabled-001",
      });

      expect(captured[0].subtotal).toBe(7600);
      expect(captured[0].platformFee).toBe(0);
      expect(captured[0].deliveryFee).toBe(500);
      expect(captured[0].totalAmount).toBe(8100);
      expect(captured[0].restaurantCommission).toBe(1140);

      expect(order.subtotalMinor).toBe(760_000);
      expect(order.platformFeeMinor).toBe(0);
      expect(order.deliveryFeeMinor).toBe(50_000);
      expect(order.totalAmountMinor).toBe(810_000);
      expect(order.restaurantCommissionMinor).toBe(calculateRestaurantCommission(760_000));
      expect(order.restaurantNetMinor).toBe(646_000);
      expect(order.deliveryCommissionMinor).toBe(calculateDeliveryCommission(50_000));
      expect(order.riderEarningsMinor).toBe(calculateRiderEarnings(50_000));

      // Paystack payment initialization uses stored ₦8,100 (810,000 kobo)
      vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
        id: order.id,
        orderNumber: order.orderNumber,
        status: "PENDING_PAYMENT",
        totalAmount: 8100,
        currency: "NGN",
        customer: { userId: customerUserId },
        payment: null,
      } as any);
      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: customerUserId,
        email: "customer@chovia.app",
      } as any);
      const paystackSpy = vi.spyOn(paystackService, "initializeTransaction").mockResolvedValue({
        authorizationUrl: "https://paystack.mock/pay",
        accessCode: "acc_123",
        reference: "ref_123",
      });
      vi.spyOn(prisma.payment, "upsert").mockResolvedValue({
        id: "pay-1",
        orderId: order.id,
        amount: 8100,
        currency: "NGN",
        provider: "PAYSTACK",
        providerReference: "ref_123",
        status: "PENDING",
        paidAt: null,
        createdAt: new Date(),
      } as any);

      await paymentsService.initializePayment(customerUserId, {
        orderId: order.id,
      });
      expect(paystackSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          amountMinor: 810_000,
        }),
      );
    });

    it("enabled state (true): Cart, Checkout, Order Snapshot, and Paystack init apply ₦228 once -> ₦8,328 without altering commissions", async () => {
      __setCustomerPlatformFeeEnabledForTest(true);
      const captured: any[] = [];
      mockVerifiedOrderFlow(captured);
      vi.spyOn(prisma.paymentAttempt, "update").mockResolvedValue({} as any);

      const cartQuote = await cartService.getCart(customerUserId, addressId);
      expect(cartQuote.pricing.subtotalMinor).toBe(760_000);
      expect(cartQuote.pricing.platformFeeMinor).toBe(22_800);
      expect(cartQuote.pricing.deliveryFeeMinor).toBe(50_000);
      expect(cartQuote.pricing.totalMinor).toBe(832_800);

      const order = await ordersService.checkout(customerUserId, {
        addressId,
        idempotencyKey: "idem-enabled-001",
      });

      expect(captured[0].platformFee).toBe(228);
      expect(captured[0].totalAmount).toBe(8328);
      // Commissions remain untouched
      expect(captured[0].restaurantCommission).toBe(1140);
      expect(order.restaurantNetMinor).toBe(646_000);
      expect(order.deliveryCommissionMinor).toBe(10_000);
      expect(order.riderEarningsMinor).toBe(40_000);
      expect(order.platformFeeMinor).toBe(22_800);
      expect(order.totalAmountMinor).toBe(832_800);

      vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
        id: order.id,
        orderNumber: order.orderNumber,
        status: "PENDING_PAYMENT",
        totalAmount: 8328,
        currency: "NGN",
        customer: { userId: customerUserId },
        payment: null,
      } as any);
      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: customerUserId,
        email: "customer@chovia.app",
      } as any);
      const paystackSpy = vi.spyOn(paystackService, "initializeTransaction").mockResolvedValue({
        authorizationUrl: "https://paystack.mock/pay",
        accessCode: "acc_456",
        reference: "ref_456",
      });
      vi.spyOn(prisma.payment, "upsert").mockResolvedValue({
        id: "pay-2",
        orderId: order.id,
        amount: 8328,
        currency: "NGN",
        provider: "PAYSTACK",
        providerReference: "ref_456",
        status: "PENDING",
        paidAt: null,
        createdAt: new Date(),
      } as any);

      await paymentsService.initializePayment(customerUserId, {
        orderId: order.id,
      });
      expect(paystackSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          amountMinor: 832_800,
        }),
      );
    });

    it("historical orders preserve stored platformFee snapshot regardless of subsequent flag toggles", () => {
      __setCustomerPlatformFeeEnabledForTest(false);
      const historicalWithFee = serializeOrder({
        id: "ord-hist-1",
        orderNumber: "CHV-HIST-1",
        restaurantId,
        restaurant: { id: restaurantId, name: "Buka Kitchen" },
        customerId: customerProfileId,
        status: "DELIVERED",
        subtotal: 7600,
        platformFee: 228,
        deliveryFee: 500,
        totalAmount: 8328,
        restaurantCommission: 1140,
        delivery: { choviaCommission: 100, riderEarnings: 400 },
        deliveryAddressText: "VI Lagos",
        items: [],
        createdAt: new Date(),
      });
      expect(historicalWithFee.platformFeeMinor).toBe(22_800);
      expect(historicalWithFee.totalAmountMinor).toBe(832_800);

      __setCustomerPlatformFeeEnabledForTest(true);
      const historicalZeroFee = serializeOrder({
        id: "ord-hist-2",
        orderNumber: "CHV-HIST-2",
        restaurantId,
        restaurant: { id: restaurantId, name: "Buka Kitchen" },
        customerId: customerProfileId,
        status: "DELIVERED",
        subtotal: 7600,
        platformFee: 0,
        deliveryFee: 500,
        totalAmount: 8100,
        restaurantCommission: 1140,
        delivery: { choviaCommission: 100, riderEarnings: 400 },
        deliveryAddressText: "VI Lagos",
        items: [],
        createdAt: new Date(),
      });
      expect(historicalZeroFee.platformFeeMinor).toBe(0);
      expect(historicalZeroFee.totalAmountMinor).toBe(810_000);
    });
  });

  describe("Requirement D — Customer & Rider Avatar Upload Ownership Verification", () => {
    const userId = "70000000-0000-4000-8000-000000000001";
    const otherUserId = "70000000-0000-4000-8000-000000000099";

    it("rejects avatar URLs or publicIds owned by another user", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: userId,
        name: "Ada Obi",
        email: "ada@chovia.app",
        phone: "+2348011111111",
        image: null,
        role: "CUSTOMER",
      } as any);

      await expect(
        usersService.updateProfile(userId, {
          avatarPublicId: `chovia/avatars/${otherUserId}/avatar_123`,
        }),
      ).rejects.toThrow(BadRequestError);

      await expect(
        usersService.updateProfile(userId, {
          image: `https://res.cloudinary.com/demo/image/upload/v1/chovia/avatars/${otherUserId}/avatar.jpg`,
        }),
      ).rejects.toThrow(ForbiddenError);
    });

    it("verifies and stores user-owned avatar image on UserResponseDto", async () => {
      const verifySpy = vi.spyOn(cloudinaryService, "verifyAssetWithProvider").mockResolvedValue({
        publicId: `chovia/avatars/${userId}/avatar_1`,
        secureUrl: `https://res.cloudinary.com/chovia-cloud/image/upload/v1/chovia/avatars/${userId}/avatar_1.webp`,
        resourceType: "image",
        deliveryType: "upload",
        format: "webp",
        bytes: 45000,
        width: 400,
        height: 400,
      });

      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: userId,
        name: "Ada Obi",
        email: "ada@chovia.app",
        phone: "+2348011111111",
        image: null,
        role: "CUSTOMER",
      } as any);
      vi.spyOn(prisma.user, "update").mockResolvedValue({
        id: userId,
        name: "Ada Obi",
        email: "ada@chovia.app",
        phone: "+2348011111111",
        image: `https://res.cloudinary.com/chovia-cloud/image/upload/v1/chovia/avatars/${userId}/avatar_1.webp`,
        role: "CUSTOMER",
        status: "ACTIVE",
        emailVerified: true,
        phoneVerifiedAt: null,
        createdAt: new Date(),
      } as any);

      const updated = await usersService.updateProfile(userId, {
        avatarPublicId: `chovia/avatars/${userId}/avatar_1`,
      });

      expect(verifySpy).toHaveBeenCalledWith(
        `chovia/avatars/${userId}/avatar_1`,
        "avatars",
        userId,
      );
      expect(updated.image).toBe(
        `https://res.cloudinary.com/chovia-cloud/image/upload/v1/chovia/avatars/${userId}/avatar_1.webp`,
      );
    });
  });

  describe("Requirement C — Google Places, Nigeria-Only Enforcement & Rider Location Tracking", () => {
    it("enforces strict Nigeria bounding box on coordinates and addresses", async () => {
      // Lagos passes
      expect(() =>
        assertNigerianCoordinates({ latitude: 6.5244, longitude: 3.3792 }, "test point"),
      ).not.toThrow();
      // London fails
      expect(() =>
        assertNigerianCoordinates({ latitude: 51.5074, longitude: -0.1278 }, "test point"),
      ).toThrow(BadRequestError);
      // Accra fails (west of minLng)
      expect(() =>
        assertNigerianCoordinates({ latitude: 5.6037, longitude: -0.187 }, "test point"),
      ).toThrow(BadRequestError);
      expect(NIGERIA_BOUNDS.minLat).toBeGreaterThan(0);
      expect(NIGERIA_BOUNDS.maxLat).toBeLessThan(15);

      await expect(
        addressesService.create("75000000-0000-4000-8000-000000000001", {
          label: "Foreign",
          addressText: "10 Downing St, London",
          latitude: 51.5074,
          longitude: -0.1278,
          isDefault: false,
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("rejects out-of-Nigeria rider GPS coordinates", async () => {
      const riderUserId = "76000000-0000-4000-8000-000000000001";
      vi.spyOn(prisma.riderProfile, "findUnique").mockResolvedValue({
        id: "76000000-0000-4000-8000-000000000002",
        userId: riderUserId,
        firstName: "Musa",
        lastName: "Bello",
        status: "ACTIVE",
        isOnline: true,
        isAvailable: true,
        lastLatitude: 6.5244,
        lastLongitude: 3.3792,
        lastLocationUpdatedAt: new Date(),
        kycApplication: { status: "APPROVED", rejectionReason: null },
        deliveries: [],
      } as any);

      await expect(
        deliveryService.updateRiderLocation(riderUserId, {
          latitude: 40.7128,
          longitude: -74.006,
        }),
      ).rejects.toThrow(BadRequestError);
    });

    it("returns live rider coordinates and staleness indicator only to authorized customer or admin", async () => {
      const orderId = "80000000-0000-4000-8000-000000000001";
      const ownerUserId = "80000000-0000-4000-8000-000000000002";
      const ownerProfileId = "80000000-0000-4000-8000-000000000020";
      const intruderUserId = "80000000-0000-4000-8000-000000000003";
      const intruderProfileId = "80000000-0000-4000-8000-000000000030";

      vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
        id: orderId,
        orderNumber: "CHV-999",
        customerId: ownerProfileId,
        status: "OUT_FOR_DELIVERY",
        restaurant: { name: "Buka Kitchen", address: "VI", latitude: 6.4281, longitude: 3.4219 },
        delivery: {
          status: "OUT_FOR_DELIVERY",
          estimatedTimeMinutes: 14,
          rider: {
            firstName: "Musa",
            lastName: "Bello",
            lastLatitude: 6.44,
            lastLongitude: 3.43,
            lastLocationUpdatedAt: new Date(Date.now() - 10_000),
            user: { phone: "+2348090000000" },
          },
        },
        statusHistory: [],
      } as any);

      const cpSpy = vi.spyOn(prisma.customerProfile, "findUnique");
      cpSpy.mockResolvedValueOnce({ id: intruderProfileId } as any);

      await expect(
        deliveryService.trackDelivery(orderId, intruderUserId, "CUSTOMER"),
      ).rejects.toThrow(ForbiddenError);

      cpSpy.mockResolvedValueOnce({ id: ownerProfileId } as any);
      const tracking = await deliveryService.trackDelivery(orderId, ownerUserId, "CUSTOMER");
      expect(tracking.rider?.lastLatitude).toBe(6.44);
      expect(tracking.rider?.lastLongitude).toBe(3.43);
      expect(tracking.rider?.isLocationStale).toBe(false);
    });
  });

  describe("Requirement G, H, I — Ownership, One Restaurant Per Owner & Admin-Reviewed Identity Changes", () => {
    const ownerId = "90000000-0000-4000-8000-000000000001";
    const staffId = "90000000-0000-4000-8000-000000000002";
    const adminId = "90000000-0000-4000-8000-000000000003";
    const restaurantId = "90000000-0000-4000-8000-000000000010";

    it("enforces one restaurant per owner in RestaurantsService.create", async () => {
      vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
        id: ownerId,
        role: "RESTAURANT_STAFF",
        status: "ACTIVE",
      } as any);
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        name: "Existing Kitchen",
      } as any);

      await expect(
        restaurantsService.create(ownerId, "RESTAURANT_STAFF", {
          name: "Second Kitchen",
          phone: "+2348022222222",
          address: "Ikeja, Lagos, Nigeria",
          latitude: 6.6018,
          longitude: 3.3515,
          maxDeliveryDistanceKm: 10,
        }),
      ).rejects.toThrow(ConflictError);
    });

    it("blocks RESTAURANT_STAFF from staff invitations/removals and identity change requests via HTTP", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
          id: staffId,
          role: "RESTAURANT_STAFF",
          status: "ACTIVE",
        } as any);
        vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
          ownerUserId: ownerId,
          staffMemberships: [{ status: "ACTIVE", role: "RESTAURANT_STAFF" }],
        } as any);

        const staffToken = app.jwt.sign({
          id: staffId,
          email: "staff@chovia.app",
          role: "RESTAURANT_STAFF",
          status: "ACTIVE",
        });

        const inviteRes = await app.inject({
          method: "POST",
          url: `/api/v1/staff/restaurants/${restaurantId}/staff/invite`,
          headers: { authorization: `Bearer ${staffToken}` },
          payload: { email: "newstaff@chovia.app", role: "RESTAURANT_STAFF" },
        });
        expect(inviteRes.statusCode).toBe(403);

        const identityRes = await app.inject({
          method: "POST",
          url: `/api/v1/restaurants/${restaurantId}/identity-change-requests`,
          headers: { authorization: `Bearer ${staffToken}` },
          payload: {
            proposedValues: { restaurantName: "Hijacked Name" },
            reason: "Testing boundary",
          },
        });
        expect(identityRes.statusCode).toBe(403);
      } finally {
        await app.close();
      }
    }, 15000);

    it("blocks direct identity field updates via PATCH /restaurants/:id and blocks removing owner membership", async () => {
      vi.spyOn(prisma.restaurant, "findUnique").mockResolvedValue({
        id: restaurantId,
        ownerUserId: ownerId,
        name: "Buka Kitchen",
        phone: "+2348012345678",
        email: "buka@chovia.app",
        address: "14 Adeola Odeku, VI, Lagos",
        placeId: "place_1",
        latitude: 6.4281,
        longitude: 3.4219,
        owner: { id: ownerId, name: "Owner", email: "owner@chovia.app", phone: "+2348011111111" },
      } as any);
      vi.spyOn(prisma.restaurantStaffMembership, "findUnique").mockResolvedValue({
        userId: ownerId,
        restaurantId,
        role: "RESTAURANT_OWNER",
        status: "ACTIVE",
      } as any);

      await expect(
        restaurantsService.update(restaurantId, ownerId, "RESTAURANT_STAFF", {
          name: "Renamed Without Approval",
        }),
      ).rejects.toThrow(ForbiddenError);

      vi.spyOn(prisma.restaurantStaffMembership, "findUnique").mockResolvedValue({
        id: "mem-owner-1",
        userId: ownerId,
        restaurantId,
        role: "RESTAURANT_OWNER",
        status: "ACTIVE",
        restaurant: { ownerUserId: ownerId },
      } as any);

      await expect(
        restaurantStaffService.revokeMembership(restaurantId, "mem-owner-1"),
      ).rejects.toThrow(ForbiddenError);
    });

    it("admin approves identity change atomically, resets emailVerified when owner email changes, and writes audit + notification", async () => {
      const requestId = "91000000-0000-4000-8000-000000000001";
      const restaurantUpdateSpy = vi.fn().mockResolvedValue({
        id: restaurantId,
        name: "Buka Kitchen Express",
        email: "express@chovia.app",
        phone: "+2348012345678",
      });
      const userUpdateSpy = vi.fn().mockResolvedValue({
        id: ownerId,
        name: "Owner",
        email: "newowner@chovia.app",
        phone: "+2348011111111",
      });
      const auditSpy = vi.fn().mockResolvedValue({});
      const notifSpy = vi.fn().mockResolvedValue({});

      vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => {
        const tx = {
          restaurantIdentityChangeRequest: {
            findUnique: vi.fn().mockResolvedValue({
              id: requestId,
              restaurantId,
              requestedByUserId: ownerId,
              status: "PENDING",
              proposedValues: {
                restaurantName: "Buka Kitchen Express",
                restaurantEmail: "express@chovia.app",
                ownerEmail: "newowner@chovia.app",
              },
              reason: "Rebranding and new owner email",
              restaurant: {
                id: restaurantId,
                name: "Buka Kitchen",
                email: "buka@chovia.app",
                phone: "+2348012345678",
                owner: {
                  id: ownerId,
                  name: "Owner",
                  email: "owner@chovia.app",
                  phone: "+2348011111111",
                  emailVerified: true,
                  phoneVerifiedAt: null,
                },
              },
              requestedBy: { name: "Owner" },
            }),
            update: vi.fn().mockResolvedValue({
              id: requestId,
              restaurantId,
              requestedByUserId: ownerId,
              status: "APPROVED",
              currentValues: {},
              proposedValues: {
                restaurantName: "Buka Kitchen Express",
                restaurantEmail: "express@chovia.app",
                ownerEmail: "newowner@chovia.app",
              },
              reason: "Rebranding and new owner email",
              rejectionReason: null,
              reviewedByUserId: adminId,
              reviewedAt: new Date(),
              createdAt: new Date(),
              updatedAt: new Date(),
              restaurant: { name: "Buka Kitchen Express" },
              requestedBy: { name: "Owner" },
              reviewedBy: { name: "Super Admin" },
            }),
          },
          user: {
            findUnique: vi.fn().mockResolvedValue(null),
            update: userUpdateSpy,
          },
          restaurant: {
            update: restaurantUpdateSpy,
          },
          auditLog: { create: auditSpy },
          notification: { create: notifSpy },
        };
        return callback(tx);
      });

      const res = await adminService.approveIdentityChangeRequest(adminId, requestId, {});
      expect(res.status).toBe("APPROVED");
      expect(restaurantUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: "Buka Kitchen Express",
            email: "express@chovia.app",
          }),
        }),
      );
      expect(userUpdateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: "newowner@chovia.app",
            emailVerified: false,
            emailVerifiedAt: null,
          }),
        }),
      );
      expect(auditSpy).toHaveBeenCalledTimes(1);
      expect(notifSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe("Requirement F — Staff Invitations (LAN URLs & Anti-Takeover Security)", () => {
    it("constructs invitation links using RESTAURANT_PORTAL_URL /invite/accept?token=...&email=...", async () => {
      const sendSpy = vi.spyOn(resendService, "sendEmail").mockResolvedValue({
        messageId: "msg_1",
        provider: "MOCK",
      });

      const originalPortalUrl = env.RESTAURANT_PORTAL_URL;
      (env as any).RESTAURANT_PORTAL_URL = "http://192.168.1.42:3001";
      try {
        await resendService.sendStaffInvitation(
          "chef@buka.ng",
          "Buka Kitchen",
          "RESTAURANT_STAFF",
          "tok_secret_123",
        );
      } finally {
        (env as any).RESTAURANT_PORTAL_URL = originalPortalUrl;
      }

      expect(sendSpy).toHaveBeenCalledTimes(1);
      const emailArgs = sendSpy.mock.calls[0]?.[0];
      expect(emailArgs?.text).toContain(
        "http://192.168.1.42:3001/invite/accept?token=tok_secret_123&email=chef%40buka.ng",
      );
    });

    it("prevents account takeover on acceptInvitation when an account with the email already exists", async () => {
      const rawToken = "invite-token-secure";
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const realHash = await hashPassword("ExistingStrongPass123!");

      vi.spyOn(prisma.staffInvitation, "findUnique").mockResolvedValue({
        id: "inv-1",
        email: "existing@chovia.app",
        restaurantId: "rest-1",
        role: "RESTAURANT_STAFF",
        tokenHash,
        expiresAt: new Date(Date.now() + 3600_000),
        acceptedAt: null,
        revokedAt: null,
        restaurant: { id: "rest-1", name: "Buka" },
      } as any);

      // 1. Existing CUSTOMER cannot be hijacked into RESTAURANT_STAFF
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: "u-cust",
              role: "CUSTOMER",
              status: "ACTIVE",
              passwordHash: realHash,
            }),
          },
        }),
      );

      await expect(
        restaurantStaffService.acceptInvitation({
          token: rawToken,
          email: "existing@chovia.app",
          firstName: "Attacker",
          lastName: "Test",
          phone: "+2348011112222",
          password: "NewAttackerPassword123!",
        }),
      ).rejects.toThrow(ConflictError);

      // 2. Existing RESTAURANT_STAFF with wrong password cannot overwrite password
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: any) =>
        cb({
          user: {
            findUnique: vi.fn().mockResolvedValue({
              id: "u-staff",
              role: "RESTAURANT_STAFF",
              status: "ACTIVE",
              passwordHash: realHash,
            }),
          },
        }),
      );

      await expect(
        restaurantStaffService.acceptInvitation({
          token: rawToken,
          email: "existing@chovia.app",
          firstName: "Staff",
          lastName: "User",
          phone: "+2348011112222",
          password: "WrongPassword123!",
        }),
      ).rejects.toThrow(UnauthorizedError);
    });
  });

  describe("Requirement E & J — Dynamic Cuisines Endpoint & Cart Mutation Query Optimization", () => {
    it("serves active cuisines on both /cuisines and /taxonomy/cuisines", async () => {
      const app = await buildApp();
      await app.ready();
      try {
        vi.spyOn(prisma.cuisineCategory, "findMany").mockResolvedValue([
          {
            id: "c0000000-0000-4000-8000-000000000001",
            name: "Nigerian",
            description: null,
            imageUrl: null,
            isActive: true,
            createdAt: new Date("2026-11-28T00:00:00.000Z"),
          },
        ] as any);

        const res1 = await app.inject({ method: "GET", url: "/api/v1/cuisines" });
        const res2 = await app.inject({ method: "GET", url: "/api/v1/taxonomy/cuisines" });
        expect(res1.statusCode).toBe(200);
        expect(res2.statusCode).toBe(200);
        expect(res1.json()).toEqual(res2.json());
      } finally {
        await app.close();
      }
    });

    it("measures CartService updateItemQuantity with minimal DB round trips (<= 4 queries)", async () => {
      const userId = "a0000000-0000-4000-8000-000000000001";
      const customerId = "a0000000-0000-4000-8000-000000000002";
      const cartItemId = "a0000000-0000-4000-8000-000000000003";
      const restaurantId = "a0000000-0000-4000-8000-000000000004";
      const cartId = "a0000000-0000-4000-8000-000000000005";
      let dbQueries = 0;

      vi.spyOn(prisma.cartItem, "findFirst").mockImplementation((async () => {
        dbQueries += 1;
        return {
          id: cartItemId,
          cartId,
          menuItemId: "a0000000-0000-4000-8000-000000000006",
          quantity: 1,
          menuItem: {
            id: "a0000000-0000-4000-8000-000000000006",
            name: "Jollof",
            availability: "AVAILABLE",
            isArchived: false,
            maxQuantity: 10,
          },
          cart: {
            id: cartId,
            customerId,
            restaurantId,
          },
        };
      }) as any);

      vi.spyOn(prisma.cartItem, "update").mockImplementation((async () => {
        dbQueries += 1;
        return {};
      }) as any);

      vi.spyOn(prisma.cartItem, "findMany").mockImplementation((async () => {
        dbQueries += 1;
        return [
          {
            id: cartItemId,
            menuItemId: "a0000000-0000-4000-8000-000000000006",
            quantity: 2,
            menuItem: {
              id: "a0000000-0000-4000-8000-000000000006",
              name: "Jollof",
              price: 5500,
              imageUrl: null,
              maxQuantity: 10,
              availability: "AVAILABLE",
            },
          },
        ];
      }) as any);

      vi.spyOn(prisma.restaurant, "findUnique").mockImplementation((async () => {
        dbQueries += 1;
        return {
          id: restaurantId,
          name: "Buka",
          latitude: 6.5244,
          longitude: 3.3792,
        };
      }) as any);

      vi.spyOn(prisma.address, "findFirst").mockResolvedValue(null);

      const startedAt = performance.now();
      const updated = await cartService.updateItemQuantity(userId, cartItemId, { quantity: 2 });
      const elapsedMs = performance.now() - startedAt;

      expect(updated.pricing.subtotalMinor).toBe(1_100_000);
      expect(updated.pricing.platformFeeMinor).toBe(calculatePlatformFee(1_100_000));
      expect(dbQueries).toBeLessThanOrEqual(4);
      expect(elapsedMs).toBeLessThan(100);
    });
  });
});
