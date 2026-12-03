import { afterEach, describe, expect, it, vi } from "vitest";
import { PaystackService } from "../integrations/paystack/paystack.service.js";

const paystack = new PaystackService({
  secretKey: "sk_test_1234567890abcdef1234567890abcdef",
  environment: "test",
  isMock: false,
});

describe("Paystack disbursement API adapter", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads active Nigerian banks and returns only public name/code fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: [
                { name: "First Bank", code: "011", active: true, id: 1 },
                { name: "Inactive Bank", code: "999", active: false, id: 2 },
              ],
            }),
            { status: 200 },
          ),
      ),
    );

    await expect(paystack.listNigerianBanks()).resolves.toEqual([
      { name: "First Bank", code: "011" },
    ]);
  });

  it("resolves account details without returning or logging the account number", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: { account_number: "0123456789", account_name: "Test Account Holder" },
            }),
            { status: 200 },
          ),
      ),
    );

    await expect(paystack.resolveBankAccount("0123456789", "011")).resolves.toEqual({
      accountName: "Test Account Holder",
    });
    const [url] = vi.mocked(fetch).mock.calls[0]!;
    expect(String(url)).toContain("account_number=0123456789");
  });

  it("uses the verified NUBAN recipient contract and returns the opaque recipient code", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: true,
            data: { recipient_code: "RCP_test", name: "Test Holder", active: true },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      paystack.createTransferRecipient({
        name: "Test Holder",
        accountNumber: "0123456789",
        bankCode: "011",
      }),
    ).resolves.toEqual({ recipientCode: "RCP_test", name: "Test Holder" });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toMatchObject({
      type: "nuban",
      name: "Test Holder",
      account_number: "0123456789",
      bank_code: "011",
      currency: "NGN",
    });
  });

  it("submits and verifies transfers in kobo against an immutable reference", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            status: true,
            data: {
              id: 123,
              reference: "CHV-WD-immutable",
              transfer_code: "TRF_test",
              status: "pending",
              amount: 25_500,
              currency: "NGN",
            },
          }),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      paystack.initiateTransfer({
        recipientCode: "RCP_test",
        amountMinor: 25_500,
        reference: "CHV-WD-immutable",
        reason: "Approved rider withdrawal",
      }),
    ).resolves.toMatchObject({
      reference: "CHV-WD-immutable",
      status: "pending",
      amountMinor: 25_500,
      currency: "NGN",
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toMatchObject({
      amount: 25_500,
      source: "balance",
      reference: "CHV-WD-immutable",
    });

    await expect(paystack.verifyTransfer("CHV-WD-immutable")).resolves.toMatchObject({
      reference: "CHV-WD-immutable",
      status: "pending",
      amountMinor: 25_500,
    });
    expect(String(fetchMock.mock.calls[1]![0])).toContain("/transfer/verify/CHV-WD-immutable");
    for (const [, init] of fetchMock.mock.calls) {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("rejects mock transfer operations and an altered provider reference", async () => {
    const mockPaystack = new PaystackService({
      secretKey: "sk_test_only_for_mock_mode",
      environment: "test",
      isMock: true,
    });
    await expect(
      mockPaystack.initiateTransfer({
        recipientCode: "RCP_test",
        amountMinor: 100,
        reference: "ref-1",
        reason: "test",
      }),
    ).rejects.toThrow(/unavailable in mock mode/);

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              status: true,
              data: {
                id: 1,
                reference: "different-ref",
                transfer_code: "TRF_test",
                status: "pending",
                amount: 100,
                currency: "NGN",
              },
            }),
            { status: 200 },
          ),
      ),
    );
    await expect(
      paystack.initiateTransfer({
        recipientCode: "RCP_test",
        amountMinor: 100,
        reference: "ref-1",
        reason: "test",
      }),
    ).rejects.toThrow(/does not match the requested transfer/);
  });
});
