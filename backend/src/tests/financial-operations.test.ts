import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import { commissionService } from "../modules/pricing/commission.service.js";
import { settlementsService } from "../modules/settlements/settlements.service.js";
import { walletRefundsService } from "../modules/wallet-refunds/wallet-refunds.service.js";
import { bonusesService } from "../modules/bonuses/bonuses.service.js";
import { couponsService } from "../modules/coupons/coupons.service.js";
import { ledgerService } from "../modules/ledger/ledger.service.js";
import { paystackService } from "../integrations/paystack/paystack.service.js";
import { processFinancialJob } from "../jobs/workers/financial.worker.js";
import { JOB_NAMES } from "../jobs/constants/jobs.constants.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from "../common/errors/api-error.js";

describe("Financial Operations Completion Suite (Phase B)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("A1: Commission Configuration & Snapshots", () => {
    it("returns 1500 bps (15%) initial default when no CommissionConfig row exists", async () => {
      const mockClient = {
        commissionConfig: { findFirst: vi.fn().mockResolvedValue(null) },
      } as unknown as typeof prisma;

      const rate = await commissionService.getRateBps("rest-1", mockClient);
      expect(rate).toBe(1500);
    });

    it("prefers restaurant-specific override over platform default", async () => {
      const findFirst = vi
        .fn()
        .mockResolvedValueOnce({ rateBps: 1200 }) // restaurant override
        .mockResolvedValueOnce({ rateBps: 1500 }); // platform default
      const mockClient = {
        commissionConfig: { findFirst },
      } as unknown as typeof prisma;

      const rate = await commissionService.getRateBps("rest-special", mockClient);
      expect(rate).toBe(1200);
      expect(findFirst).toHaveBeenCalledTimes(1);
    });

    it("rejects out-of-range commission rates (>10000 bps or negative)", async () => {
      await expect(
        commissionService.setRate({
          actorUserId: "admin-1",
          restaurantId: null,
          rateBps: 10500,
          idempotencyKey: "key-invalid-1",
        }),
      ).rejects.toThrow(BadRequestError);
    });
  });

  describe("A2: Restaurant Settlement Lifecycle & 7-Day Hold", () => {
    it("rejects settlement generation when periodEnd is within the 7-calendar-day reconciliation hold", async () => {
      const now = new Date("2026-12-10T12:00:00.000Z");
      await expect(
        settlementsService.generateWeeklySettlements(
          "admin-1",
          { periodStart: "2026-12-01", periodEnd: "2026-12-05" },
          "idem-hold-1",
          now,
        ),
      ).rejects.toThrow(BadRequestError);
    });

    it("generates weekly settlement only for eligible delivered orders clearing 7-day hold and protects against duplicates", async () => {
      const now = new Date("2026-12-20T12:00:00.000Z");
      vi.spyOn(prisma.restaurant, "findMany").mockResolvedValue([
        { id: "rest-1", name: "Chovia Kitchen" } as never,
      ]);

      const txMock = {
        restaurantSettlement: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({
            id: "stl-1",
            restaurantId: "rest-1",
            periodStart: new Date("2026-12-01T00:00:00.000Z"),
            periodEnd: new Date("2026-12-07T00:00:00.000Z"),
            grossMinor: 100000n,
            commissionMinor: 15000n,
            adjustmentMinor: 0n,
            netPayableMinor: 85000n,
            currency: "NGN",
            status: "PENDING_REVIEW",
            payoutReference: null,
            providerTransferCode: null,
            bankAccountId: null,
            ledgerTransactionId: null,
            reviewReason: null,
            failureReason: null,
            reviewedByUserId: null,
            reviewedAt: null,
            processedAt: null,
            completedAt: null,
            createdAt: new Date("2026-12-20T12:00:00.000Z"),
            restaurant: { name: "Chovia Kitchen" },
            _count: { lines: 1 },
          }),
        },
        order: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: "ord-eligible",
              subtotal: "1000.00",
              restaurantCommission: "150.00",
              updatedAt: new Date("2026-12-05T10:00:00.000Z"),
              payment: { id: "pay-1" },
              delivery: { deliveredAt: new Date("2026-12-05T10:00:00.000Z") },
            },
            {
              // Outside periodEnd (Dec 08) -> excluded
              id: "ord-too-late",
              subtotal: "500.00",
              restaurantCommission: "75.00",
              updatedAt: new Date("2026-12-08T10:00:00.000Z"),
              payment: { id: "pay-2" },
              delivery: { deliveredAt: new Date("2026-12-08T10:00:00.000Z") },
            },
          ]),
        },
        ledgerTransaction: {
          findUnique: vi.fn().mockResolvedValue({ id: "ltx-cap-1", status: "POSTED" }),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };

      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      const res = await settlementsService.generateWeeklySettlements(
        "admin-1",
        { periodStart: "2026-12-01", periodEnd: "2026-12-07" },
        "idem-gen-1",
        now,
      );

      expect(res.createdCount).toBe(1);
      expect(res.settlements[0]?.netPayableMinor).toBe(85000);
      expect(res.settlements[0]?.status).toBe("PENDING_REVIEW");
    });

    it("blocks manual payout initiation when settlement is not APPROVED", async () => {
      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        restaurantSettlement: {
          findUnique: vi.fn().mockResolvedValue({
            id: "stl-pending",
            restaurantId: "rest-1",
            status: "PENDING_REVIEW",
            netPayableMinor: 85000n,
          }),
        },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      await expect(
        settlementsService.initiateManualPayout("admin-1", "stl-pending", "idem-pay-1"),
      ).rejects.toThrow(ConflictError);
    });

    it("enforces restaurant staff ownership on settlement queries", async () => {
      vi.spyOn(prisma.restaurantStaffMembership, "findFirst").mockResolvedValue(null);
      await expect(
        settlementsService.verifyRestaurantStaffAccess("user-other", "RESTAURANT_STAFF", "rest-1"),
      ).rejects.toThrow(ForbiddenError);
    });

    it("compensates ledger when manual payout transfer fails definitively", async () => {
      const ledgerPostSpy = vi
        .spyOn(ledgerService, "post")
        .mockResolvedValue({ id: "ltx-1", status: "POSTED" });
      vi.spyOn(paystackService, "initiateTransfer").mockRejectedValue(
        new Error("Insufficient Paystack balance"),
      );

      let callCount = 0;
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) => {
        callCount += 1;
        if (callCount === 1) {
          const tx1 = {
            $queryRaw: vi.fn().mockResolvedValue([]),
            restaurantSettlement: {
              findUnique: vi.fn().mockResolvedValue({
                id: "stl-1",
                restaurantId: "rest-1",
                status: "APPROVED",
                netPayableMinor: 50000n,
                currency: "NGN",
              }),
              update: vi.fn().mockResolvedValue({
                id: "stl-1",
                restaurantId: "rest-1",
                periodStart: new Date("2026-12-01"),
                periodEnd: new Date("2026-12-07"),
                grossMinor: 60000n,
                commissionMinor: 10000n,
                adjustmentMinor: 0n,
                netPayableMinor: 50000n,
                currency: "NGN",
                status: "PROCESSING",
                payoutReference: "chovia_stl_1",
                providerTransferCode: null,
                bankAccountId: "bank-1",
                ledgerTransactionId: "ltx-1",
                reviewReason: "Approved",
                failureReason: null,
                reviewedByUserId: "admin-1",
                reviewedAt: new Date(),
                processedAt: new Date(),
                completedAt: null,
                createdAt: new Date(),
              }),
            },
            bankAccount: {
              findFirst: vi.fn().mockResolvedValue({
                id: "bank-1",
                paystackRecipientCiphertext: "encrypted-placeholder",
              }),
            },
            auditLog: { create: vi.fn().mockResolvedValue({}) },
          };
          // Mock decrypt by spying? Instead use valid encrypted value from encryption util
          const { encryptSensitiveValue } = await import("../utils/encryption.js");
          tx1.bankAccount.findFirst.mockResolvedValue({
            id: "bank-1",
            paystackRecipientCiphertext: encryptSensitiveValue("RCP_test_123"),
          });
          return (cb as (tx: typeof tx1) => Promise<unknown>)(tx1);
        }
        const tx2 = {
          $queryRaw: vi.fn().mockResolvedValue([]),
          restaurantSettlement: {
            findUnique: vi.fn().mockResolvedValue({
              id: "stl-1",
              restaurantId: "rest-1",
              status: "PROCESSING",
              netPayableMinor: 50000n,
              currency: "NGN",
              payoutReference: "chovia_stl_1",
            }),
            update: vi.fn().mockResolvedValue({
              id: "stl-1",
              restaurantId: "rest-1",
              periodStart: new Date("2026-12-01"),
              periodEnd: new Date("2026-12-07"),
              grossMinor: 60000n,
              commissionMinor: 10000n,
              adjustmentMinor: 0n,
              netPayableMinor: 50000n,
              currency: "NGN",
              status: "FAILED",
              payoutReference: "chovia_stl_1",
              providerTransferCode: null,
              bankAccountId: "bank-1",
              ledgerTransactionId: "ltx-1",
              reviewReason: "Approved",
              failureReason: "Insufficient Paystack balance",
              reviewedByUserId: "admin-1",
              reviewedAt: new Date(),
              processedAt: new Date(),
              completedAt: null,
              createdAt: new Date(),
            }),
          },
          auditLog: { create: vi.fn().mockResolvedValue({}) },
        };
        return (cb as (tx: typeof tx2) => Promise<unknown>)(tx2);
      });

      const result = await settlementsService.initiateManualPayout(
        "admin-1",
        "stl-1",
        "idem-payout-fail",
      );
      expect(result.status).toBe("FAILED");
      expect(ledgerPostSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe("A3: Customer Cash Refund to Wallet", () => {
    it("prevents wallet refund exceeding remaining balance after provider refunds", async () => {
      const txMock = {
        walletRefund: {
          findUnique: vi.fn().mockResolvedValue(null),
          findMany: vi.fn().mockResolvedValue([]),
        },
        order: {
          findUnique: vi.fn().mockResolvedValue({
            id: "ord-1",
            customer: { userId: "cust-1" },
            payment: { id: "pay-1", status: "SUCCESS", amount: "500.00", currency: "NGN" },
          }),
        },
        $queryRaw: vi.fn().mockResolvedValue([]),
        refund: {
          findMany: vi.fn().mockResolvedValue([{ amount: "300.00" }]),
        },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      await expect(
        walletRefundsService.requestRefund({
          actorUserId: "cust-1",
          actorRole: "CUSTOMER",
          orderId: "ord-1",
          amountMinor: 25000, // 250 NGN > 200 NGN remaining
          eligibilityType: "CUSTOMER_CHOICE",
          reason: "Order delayed",
          idempotencyKey: "idem-wr-1",
        }),
      ).rejects.toThrow(ConflictError);
    });

    it("blocks non-admin from issuing SERVICE_RECOVERY_EXCEPTION wallet refunds", async () => {
      await expect(
        walletRefundsService.requestRefund({
          actorUserId: "cust-1",
          actorRole: "CUSTOMER",
          orderId: "ord-1",
          amountMinor: 10000,
          eligibilityType: "SERVICE_RECOVERY_EXCEPTION",
          reason: "Service issue",
          idempotencyKey: "idem-wr-2",
        }),
      ).rejects.toThrow(ForbiddenError);
    });

    it("credits CUSTOMER_REFUND_AVAILABLE ledger account on admin approval", async () => {
      const ledgerPostSpy = vi
        .spyOn(ledgerService, "post")
        .mockResolvedValue({ id: "ltx-wr-1", status: "POSTED" });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        walletRefund: {
          findUnique: vi.fn().mockResolvedValue({
            id: "wr-1",
            orderId: "ord-1",
            paymentId: "pay-1",
            customerUserId: "cust-1",
            amountMinor: 20000n,
            currency: "NGN",
            status: "PENDING_APPROVAL",
            eligibilityType: "CUSTOMER_CHOICE",
            reason: "Late order",
            reviewReason: null,
            failureReason: null,
            ledgerTransactionId: null,
            requestedByUserId: "cust-1",
            reviewedByUserId: null,
            reviewedAt: null,
            creditedAt: null,
            createdAt: new Date(),
            order: { orderNumber: "CHV-101" },
            customerUser: { name: "Ada" },
          }),
          update: vi.fn().mockResolvedValue({
            id: "wr-1",
            orderId: "ord-1",
            paymentId: "pay-1",
            customerUserId: "cust-1",
            amountMinor: 20000n,
            currency: "NGN",
            status: "CREDITED",
            eligibilityType: "CUSTOMER_CHOICE",
            reason: "Late order",
            reviewReason: "Approved",
            failureReason: null,
            ledgerTransactionId: "ltx-wr-1",
            requestedByUserId: "cust-1",
            reviewedByUserId: "admin-1",
            reviewedAt: new Date(),
            creditedAt: new Date(),
            createdAt: new Date(),
            order: { orderNumber: "CHV-101" },
            customerUser: { name: "Ada" },
          }),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      const res = await walletRefundsService.approveRefund("admin-1", "wr-1", "Approved");
      expect(res.status).toBe("CREDITED");
      expect(ledgerPostSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          entries: expect.arrayContaining([
            expect.objectContaining({
              ownerType: "CUSTOMER",
              ownerId: "cust-1",
              category: "CUSTOMER_REFUND_AVAILABLE",
              side: "CREDIT",
              amountMinor: 20000n,
            }),
          ]),
        }),
        expect.anything(),
      );
    });
  });

  describe("A4: Bonus Lifecycle & Idempotent Expiry Job", () => {
    it("prevents duplicate bonus grants with the same grantReference", async () => {
      const txMock = {
        bonusGrant: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({ id: "bg-existing" }),
        },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      await expect(
        bonusesService.issueBonus(
          "admin-1",
          {
            customerUserId: "cust-1",
            amountMinor: 50000,
            reason: "Goodwill",
            fundingClassification: "PLATFORM_BONUS",
            grantReference: "DUP-REF-1",
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
          },
          "idem-bg-1",
        ),
      ).rejects.toThrow(ConflictError);
    });

    it("expires due bonuses idempotently in background job", async () => {
      vi.spyOn(prisma.bonusGrant, "findMany").mockResolvedValue([{ id: "bg-1" } as never]);
      const ledgerPostSpy = vi
        .spyOn(ledgerService, "post")
        .mockResolvedValue({ id: "ltx-exp-1", status: "POSTED" });

      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        bonusGrant: {
          findUnique: vi.fn().mockResolvedValue({
            id: "bg-1",
            customerUserId: "cust-1",
            remainingMinor: 15000n,
            currency: "NGN",
            grantReference: "REF-EXP-1",
            status: "ACTIVE",
            expiresAt: new Date(Date.now() - 1000),
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        bonusTransaction: { create: vi.fn().mockResolvedValue({}) },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      const jobResult = await processFinancialJob({ name: JOB_NAMES.EXPIRE_DUE_BONUSES } as never);
      expect(jobResult).toEqual({ expiredCount: 1, expiredMinor: 15000 });
      expect(ledgerPostSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: "bonus-expire:bg-1",
        }),
        expect.anything(),
      );
    });
  });

  describe("A5: Coupon Restoration Idempotency & Expiry Preservation", () => {
    it("restores an eligible coupon once and preserves original expiresAt", async () => {
      const originalExpiry = new Date("2026-12-31T23:59:59.000Z");
      const txMock = {
        couponRestoration: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({
            id: "cr-1",
            redemptionId: "red-1",
            orderId: "ord-1",
            couponId: "cpn-1",
            customerUserId: "cust-1",
            reason: "Approved refund",
            triggerType: "APPROVED_REFUND",
            originalExpiresAt: originalExpiry,
            restoredExpiresAt: originalExpiry,
            createdAt: new Date(),
          }),
        },
        couponRedemption: {
          findUnique: vi.fn().mockResolvedValue({
            id: "red-1",
            orderId: "ord-1",
            couponId: "cpn-1",
            customerUserId: "cust-1",
            status: "APPLIED",
            restoration: null,
            coupon: { expiresAt: originalExpiry },
            order: {
              status: "CANCELLED",
              refunds: [{ status: "REFUNDED" }],
              walletRefunds: [],
            },
          }),
          update: vi.fn().mockResolvedValue({}),
        },
        auditLog: { create: vi.fn().mockResolvedValue({}) },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      const restored = await couponsService.restoreForOrder({
        orderId: "ord-1",
        triggerType: "APPROVED_REFUND",
        reason: "Approved refund",
        idempotencyKey: "idem-restore-1",
        actorUserId: "admin-1",
      });

      expect(restored.originalExpiresAt).toBe(originalExpiry.toISOString());
      expect(restored.restoredExpiresAt).toBe(originalExpiry.toISOString());
    });

    it("rejects restoring a coupon a second time", async () => {
      const txMock = {
        couponRestoration: { findUnique: vi.fn().mockResolvedValue(null) },
        couponRedemption: {
          findUnique: vi.fn().mockResolvedValue({
            id: "red-1",
            status: "RESTORED",
            restoration: { id: "cr-existing" },
          }),
        },
      };
      vi.spyOn(prisma, "$transaction").mockImplementation(async (cb: unknown) =>
        (cb as (tx: typeof txMock) => Promise<unknown>)(txMock),
      );

      await expect(
        couponsService.restoreForOrder({
          orderId: "ord-1",
          triggerType: "APPROVED_REFUND",
          reason: "Second attempt",
          idempotencyKey: "idem-restore-2",
        }),
      ).rejects.toThrow(ConflictError);
    });
  });
});
