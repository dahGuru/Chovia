/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import { paystackService } from "../integrations/paystack/paystack.service.js";
import { ledgerService } from "../modules/ledger/ledger.service.js";
import { WalletService } from "../modules/wallet/wallet.service.js";
import { encryptSensitiveValue } from "../utils/encryption.js";

const userId = "11111111-1111-4111-8111-111111111111";
const bankAccountId = "22222222-2222-4222-8222-222222222222";
const withdrawalId = "33333333-3333-4333-8333-333333333333";

describe("wallet service security and idempotency", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("encrypts bank details and only returns a masked account number", async () => {
    vi.spyOn(prisma.customerProfile, "findUnique").mockResolvedValue({ id: "profile-1" } as never);
    let saved: Record<string, unknown> | undefined;
    vi.spyOn(prisma.bankAccount, "findUnique").mockResolvedValue(null);
    vi.spyOn(prisma.bankAccount, "create").mockImplementation(async ({ data }: any) => {
      saved = data;
      return {
        id: bankAccountId,
        ...data,
        verifiedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as any;
    });
    vi.spyOn(prisma.bankAccount, "update").mockImplementation(
      async ({ data }: any) =>
        ({
          id: bankAccountId,
          ...saved,
          ...data,
          verifiedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        }) as any,
    );
    vi.spyOn(paystackService, "listNigerianBanks").mockResolvedValue([
      { name: "Example Bank", code: "011" },
    ]);
    vi.spyOn(paystackService, "resolveBankAccount").mockResolvedValue({
      accountName: "Test Holder",
    });
    vi.spyOn(paystackService, "createTransferRecipient").mockResolvedValue({
      recipientCode: "RCP_sensitive",
      name: "Test Holder",
    });

    const service = new WalletService();
    const result = await service.addBankAccount(userId, "CUSTOMER", {
      bankCode: "011",
      accountNumber: "0123456789",
      idempotencyKey: "bank-request-01",
    });

    expect(saved?.accountNumberCiphertext).not.toBe("0123456789");
    expect(saved?.paystackRecipientCiphertext).toBeUndefined();
    expect(result.accountNumber).toBe("****6789");
    expect(result).not.toHaveProperty("accountNumberCiphertext");
    expect(result).not.toHaveProperty("paystackRecipientCiphertext");
    expect(result.status).toBe("VERIFIED");
  });

  it("reserves funds once and keeps an uncertain transfer in reconciliation", async () => {
    const request = {
      id: withdrawalId,
      reference: "CHV-WDR-test",
      amountMinor: 2500n,
      status: "RECONCILIATION_REQUIRED",
      createdAt: new Date(),
      completedAt: null,
    };
    vi.spyOn(prisma.riderProfile, "findUnique").mockResolvedValue({ id: "rider-profile" } as never);
    vi.spyOn(prisma.withdrawalRequest, "findUnique")
      .mockResolvedValueOnce(null)
      .mockResolvedValue(request as never);
    vi.spyOn(prisma.bankAccount, "findFirst").mockResolvedValue({
      id: bankAccountId,
      paystackRecipientCiphertext: encryptSensitiveValue("RCP_sensitive"),
    } as never);
    vi.spyOn(prisma.withdrawalRequest, "findUniqueOrThrow").mockResolvedValue(request as never);
    const updateMany = vi
      .spyOn(prisma.withdrawalRequest, "updateMany")
      .mockResolvedValue({ count: 1 } as never);
    const ledgerPost = vi
      .spyOn(ledgerService, "post")
      .mockResolvedValue({ id: "ledger-reserve", status: "POSTED" });
    const tx = {
      ledgerAccount: {
        findUnique: vi.fn().mockResolvedValue({ id: "44444444-4444-4444-8444-444444444444" }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      withdrawalRequest: { create: vi.fn().mockResolvedValue(request) },
    };
    vi.spyOn(prisma, "$transaction").mockImplementation(async (callback: any) => callback(tx));
    const transfer = vi
      .spyOn(paystackService, "initiateTransfer")
      .mockRejectedValue(new Error("network timeout"));

    const service = new WalletService();
    const input = { bankAccountId, amountMinor: 2500, idempotencyKey: "withdrawal-request-01" };
    const first = await service.withdraw(userId, "RIDER", input);
    const retry = await service.withdraw(userId, "RIDER", input);

    expect(first.status).toBe("RECONCILIATION_REQUIRED");
    expect(retry.status).toBe("RECONCILIATION_REQUIRED");
    expect(ledgerPost).toHaveBeenCalledTimes(1);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "RECONCILIATION_REQUIRED" } }),
    );
  });
});
