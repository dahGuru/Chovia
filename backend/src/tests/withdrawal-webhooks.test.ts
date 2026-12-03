import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import { ledgerService } from "../modules/ledger/ledger.service.js";
import { PaymentsService } from "../modules/payments/payments.service.js";
import { paystackService } from "../integrations/paystack/paystack.service.js";

const withdrawalId = "33333333-3333-4333-8333-333333333333";
const withdrawalReference = "CHV-WD-immutable";
const actorId = "11111111-1111-4111-8111-111111111111";

function makeWithdrawal(status: "PROCESSING" | "FAILED" | "SUCCESSFUL" = "PROCESSING") {
  return {
    id: withdrawalId,
    ownerType: "CUSTOMER",
    ownerId: actorId,
    amountMinor: 25_500n,
    currency: "NGN",
    reference: withdrawalReference,
    status,
    walletAccount: {
      ownerType: "CUSTOMER",
      ownerId: actorId,
      category: "CUSTOMER_REFUND_AVAILABLE",
      currency: "NGN",
      normalSide: "CREDIT",
    },
  };
}

describe("Paystack transfer webhook settlement", () => {
  beforeEach(() => vi.restoreAllMocks());

  function stubTransaction(current: ReturnType<typeof makeWithdrawal>) {
    const tx = {
      $queryRaw: vi.fn(async () => []),
      withdrawalRequest: {
        findUnique: vi.fn(async () => current),
        updateMany: vi.fn(async ({ data }: { data: { status: string } }) => {
          current.status = data.status as typeof current.status;
          return { count: 1 };
        }),
      },
      auditLog: { create: vi.fn(async () => ({})) },
      outboxEvent: { create: vi.fn(async () => ({})) },
    };
    vi.spyOn(prisma.withdrawalRequest, "findUnique").mockResolvedValue(current as never);
    vi.spyOn(prisma, "$transaction").mockImplementation(async (callback) => callback(tx as never));
    vi.spyOn(paystackService, "verifyWebhookSignature").mockReturnValue(true);
    return tx;
  }

  it("posts the bank settlement once and ignores duplicate success webhooks", async () => {
    const withdrawal = makeWithdrawal();
    const tx = stubTransaction(withdrawal);
    const postSpy = vi
      .spyOn(ledgerService, "post")
      .mockResolvedValue({ id: "ledger-1", status: "POSTED" });
    const service = new PaymentsService();
    const body = JSON.stringify({
      event: "transfer.success",
      data: {
        reference: withdrawalReference,
        amount: 25_500,
        currency: "NGN",
        transfer_code: "TRF_test",
        id: 55,
      },
    });

    await service.handleWebhook(body, "valid-signature");
    await service.handleWebhook(body, "valid-signature");

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `withdrawal:${withdrawalId}:settle`,
        entries: expect.arrayContaining([
          expect.objectContaining({
            category: "PAYOUT_CLEARING",
            side: "DEBIT",
            amountMinor: 25_500n,
          }),
          expect.objectContaining({
            category: "PAYMENT_CLEARING",
            side: "CREDIT",
            amountMinor: 25_500n,
          }),
        ]),
      }),
      expect.any(Object),
    );
    expect(withdrawal.status).toBe("SUCCESSFUL");
    expect(tx.outboxEvent.create).toHaveBeenCalledTimes(1);
  });

  it("releases reserved funds only once when Paystack fails the transfer", async () => {
    const withdrawal = makeWithdrawal();
    stubTransaction(withdrawal);
    const postSpy = vi
      .spyOn(ledgerService, "post")
      .mockResolvedValue({ id: "ledger-release", status: "POSTED" });
    const service = new PaymentsService();
    const body = JSON.stringify({
      event: "transfer.failed",
      data: { reference: withdrawalReference, amount: 25_500, currency: "NGN" },
    });

    await service.handleWebhook(body, "valid-signature");
    await service.handleWebhook(body, "valid-signature");

    expect(withdrawal.status).toBe("FAILED");
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `withdrawal:${withdrawalId}:release`,
        entries: expect.arrayContaining([
          expect.objectContaining({ category: "PAYOUT_CLEARING", side: "DEBIT" }),
          expect.objectContaining({ category: "CUSTOMER_REFUND_AVAILABLE", side: "CREDIT" }),
        ]),
      }),
      expect.any(Object),
    );
  });

  it("quarantines a mismatched provider amount for investigation", async () => {
    const withdrawal = makeWithdrawal();
    const tx = stubTransaction(withdrawal);
    const postSpy = vi.spyOn(ledgerService, "post");
    const service = new PaymentsService();

    await service.handleWebhook(
      JSON.stringify({
        event: "transfer.success",
        data: { reference: withdrawalReference, amount: 25_400, currency: "NGN" },
      }),
      "valid-signature",
    );

    expect(tx.withdrawalRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "RECONCILIATION_REQUIRED" },
      }),
    );
    expect(postSpy).not.toHaveBeenCalled();
  });
});
