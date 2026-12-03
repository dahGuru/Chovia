import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
import { ConflictError } from "../common/errors/api-error.js";
import {
  LedgerService,
  type PostLedgerTransactionInput,
} from "../modules/ledger/ledger.service.js";

describe("LedgerService", () => {
  const service = new LedgerService();

  beforeEach(() => vi.restoreAllMocks());

  it("rejects unbalanced entries before opening a database transaction", async () => {
    const transactionSpy = vi.spyOn(prisma, "$transaction");
    const input: PostLedgerTransactionInput = {
      idempotencyKey: "ledger-test-unbalanced",
      currency: "NGN",
      description: "Test posting",
      entries: [
        {
          ownerType: "PLATFORM",
          category: "PAYMENT_CLEARING",
          normalSide: "DEBIT",
          side: "DEBIT",
          amountMinor: 100n,
        },
        {
          ownerType: "PLATFORM",
          category: "PLATFORM_REVENUE",
          normalSide: "CREDIT",
          side: "CREDIT",
          amountMinor: 99n,
        },
      ],
    };

    await expect(service.post(input)).rejects.toBeInstanceOf(ConflictError);
    expect(transactionSpy).not.toHaveBeenCalled();
  });

  it("posts a balanced transaction once and treats an identical retry as idempotent", async () => {
    const accounts = new Map<string, string>();
    let storedTransaction: { id: string; status: "POSTED"; metadata: unknown } | null = null;
    const tx = {
      ledgerTransaction: {
        findUnique: vi.fn(async () => storedTransaction),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          storedTransaction = { id: "ledger-tx-1", status: "POSTED", metadata: data.metadata };
          return { id: "ledger-tx-1" };
        }),
        update: vi.fn(async () => ({ id: "ledger-tx-1", status: "POSTED" })),
      },
      ledgerAccount: {
        upsert: vi.fn(async ({ where }: { where: { accountCode: string } }) => {
          const id = accounts.get(where.accountCode) ?? `account-${accounts.size + 1}`;
          accounts.set(where.accountCode, id);
          return {
            id,
            ownerType: where.accountCode.startsWith("PLATFORM:") ? "PLATFORM" : "CUSTOMER",
            ownerId: null,
            category: where.accountCode.split(":")[2],
            currency: "NGN",
            normalSide: where.accountCode.includes("PAYMENT_CLEARING") ? "DEBIT" : "CREDIT",
          };
        }),
      },
      ledgerEntry: { createMany: vi.fn(async () => ({ count: 2 })) },
    };
    vi.spyOn(prisma, "$transaction").mockImplementation(async (callback) =>
      callback(tx as unknown as Prisma.TransactionClient),
    );

    const input: PostLedgerTransactionInput = {
      idempotencyKey: "paystack-charge:ref-1",
      externalReference: "ref-1",
      currency: "NGN",
      description: "Order payment",
      entries: [
        {
          ownerType: "PLATFORM",
          category: "PAYMENT_CLEARING",
          normalSide: "DEBIT",
          side: "DEBIT",
          amountMinor: 1_000n,
        },
        {
          ownerType: "PLATFORM",
          category: "PLATFORM_REVENUE",
          normalSide: "CREDIT",
          side: "CREDIT",
          amountMinor: 1_000n,
        },
      ],
    };

    await expect(service.post(input)).resolves.toEqual({ id: "ledger-tx-1", status: "POSTED" });
    await expect(service.post(input)).resolves.toEqual({ id: "ledger-tx-1", status: "POSTED" });
    expect(tx.ledgerTransaction.create).toHaveBeenCalledTimes(1);
    expect(tx.ledgerEntry.createMany).toHaveBeenCalledTimes(1);
    expect(tx.ledgerTransaction.update).toHaveBeenCalledTimes(1);
  });

  it("rejects reusing an idempotency key for different financial entries", async () => {
    let storedTransaction: { id: string; status: "POSTED"; metadata: unknown } | null = null;
    const tx = {
      ledgerTransaction: {
        findUnique: vi.fn(async () => storedTransaction),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          storedTransaction = { id: "ledger-tx-2", status: "POSTED", metadata: data.metadata };
          return { id: "ledger-tx-2" };
        }),
        update: vi.fn(async () => ({ id: "ledger-tx-2", status: "POSTED" })),
      },
      ledgerAccount: {
        upsert: vi.fn(async ({ where }: { where: { accountCode: string } }) => ({
          id: where.accountCode,
          ownerType: "PLATFORM",
          ownerId: null,
          category: where.accountCode.split(":")[2],
          currency: "NGN",
          normalSide: where.accountCode.includes("PAYMENT_CLEARING") ? "DEBIT" : "CREDIT",
        })),
      },
      ledgerEntry: { createMany: vi.fn(async () => ({ count: 2 })) },
    };
    vi.spyOn(prisma, "$transaction").mockImplementation(async (callback) =>
      callback(tx as unknown as Prisma.TransactionClient),
    );

    const base: PostLedgerTransactionInput = {
      idempotencyKey: "same-key",
      currency: "NGN",
      description: "Test posting",
      entries: [
        {
          ownerType: "PLATFORM",
          category: "PAYMENT_CLEARING",
          normalSide: "DEBIT",
          side: "DEBIT",
          amountMinor: 10n,
        },
        {
          ownerType: "PLATFORM",
          category: "PLATFORM_REVENUE",
          normalSide: "CREDIT",
          side: "CREDIT",
          amountMinor: 10n,
        },
      ],
    };
    await service.post(base);
    await expect(
      service.post({
        ...base,
        entries: base.entries.map((entry) => ({ ...entry, amountMinor: 20n })),
      }),
    ).rejects.toThrow(/already used for a different transaction/);
  });
});
