import { createHash } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../database/prisma.js";
import { ConflictError, NotFoundError } from "../../common/errors/api-error.js";
import type {
  LedgerAccountCategory,
  LedgerAccountOwnerType,
  LedgerSide,
  LedgerTransactionStatus,
} from "../../generated/prisma/enums.js";

export interface LedgerPostingLine {
  ownerType: LedgerAccountOwnerType;
  ownerId?: string;
  category: LedgerAccountCategory;
  normalSide: LedgerSide;
  side: LedgerSide;
  amountMinor: bigint;
}

export interface PostLedgerTransactionInput {
  idempotencyKey: string;
  externalReference?: string;
  currency: string;
  description: string;
  metadata?: Prisma.InputJsonValue;
  entries: LedgerPostingLine[];
}

function accountCode(
  line: Pick<LedgerPostingLine, "ownerType" | "ownerId" | "category">,
  currency: string,
) {
  return `${line.ownerType}:${line.ownerId ?? "system"}:${line.category}:${currency}`;
}

function fingerprint(input: PostLedgerTransactionInput): string {
  const canonical = {
    externalReference: input.externalReference ?? null,
    currency: input.currency,
    description: input.description,
    entries: input.entries
      .map((entry) => ({
        accountCode: accountCode(entry, input.currency),
        normalSide: entry.normalSide,
        side: entry.side,
        amountMinor: entry.amountMinor.toString(),
      }))
      .sort((left, right) =>
        `${left.accountCode}:${left.side}`.localeCompare(`${right.accountCode}:${right.side}`),
      ),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export class LedgerService {
  async post(
    input: PostLedgerTransactionInput,
    transactionClient?: Prisma.TransactionClient,
  ): Promise<{ id: string; status: LedgerTransactionStatus }> {
    if (!input.idempotencyKey.trim() || !input.description.trim() || !input.currency.trim()) {
      throw new ConflictError(
        "Ledger transaction requires an idempotency key, description, and currency",
      );
    }
    if (input.entries.length < 2 || input.entries.some((entry) => entry.amountMinor <= 0n)) {
      throw new ConflictError("A ledger transaction requires at least two positive entries");
    }

    const debitTotal = input.entries
      .filter((entry) => entry.side === "DEBIT")
      .reduce((total, entry) => total + entry.amountMinor, 0n);
    const creditTotal = input.entries
      .filter((entry) => entry.side === "CREDIT")
      .reduce((total, entry) => total + entry.amountMinor, 0n);
    if (debitTotal !== creditTotal) {
      throw new ConflictError("Ledger debits and credits must balance");
    }

    const inputFingerprint = fingerprint(input);
    const runInTransaction = async (tx: Prisma.TransactionClient) => {
      const existing = await tx.ledgerTransaction.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { id: true, status: true, metadata: true },
      });
      if (existing) {
        const stored = existing.metadata as { requestFingerprint?: unknown } | null;
        if (stored?.requestFingerprint !== inputFingerprint) {
          throw new ConflictError(
            "This ledger idempotency key was already used for a different transaction",
          );
        }
        return { id: existing.id, status: existing.status };
      }

      const accountByCode = new Map<string, string>();
      for (const line of input.entries) {
        const code = accountCode(line, input.currency);
        if (accountByCode.has(code)) continue;
        const account = await tx.ledgerAccount.upsert({
          where: { accountCode: code },
          create: {
            accountCode: code,
            ownerType: line.ownerType,
            ...(line.ownerId ? { ownerId: line.ownerId } : {}),
            category: line.category,
            currency: input.currency,
            normalSide: line.normalSide,
          },
          update: {},
          select: {
            id: true,
            ownerType: true,
            ownerId: true,
            category: true,
            currency: true,
            normalSide: true,
          },
        });
        if (
          account.ownerType !== line.ownerType ||
          account.ownerId !== (line.ownerId ?? null) ||
          account.category !== line.category ||
          account.currency !== input.currency ||
          account.normalSide !== line.normalSide
        ) {
          throw new ConflictError("Ledger account definition conflicts with an existing account");
        }
        accountByCode.set(code, account.id);
      }

      const transaction = await tx.ledgerTransaction.create({
        data: {
          idempotencyKey: input.idempotencyKey,
          ...(input.externalReference ? { externalReference: input.externalReference } : {}),
          currency: input.currency,
          description: input.description,
          metadata: {
            ...(input.metadata &&
            typeof input.metadata === "object" &&
            !Array.isArray(input.metadata)
              ? input.metadata
              : {}),
            requestFingerprint: inputFingerprint,
          },
        },
        select: { id: true },
      });

      const rows = input.entries.map((line) => ({
        ledgerTransactionId: transaction.id,
        ledgerAccountId: accountByCode.get(accountCode(line, input.currency))!,
        side: line.side,
        amountMinor: line.amountMinor,
      }));
      await tx.ledgerEntry.createMany({ data: rows });

      const userBalances = new Map<string, bigint>();
      for (const line of input.entries) {
        if (!line.ownerId || (line.ownerType !== "CUSTOMER" && line.ownerType !== "RIDER"))
          continue;
        const code = accountCode(line, input.currency);
        const accountId = accountByCode.get(code)!;
        if (!userBalances.has(accountId)) {
          // Serialize concurrent spends for this account before checking its balance.
          await tx.$queryRaw`SELECT id FROM ledger_accounts WHERE id = ${accountId}::uuid FOR UPDATE`;
          const prior = await tx.ledgerEntry.groupBy({
            by: ["side"],
            where: { ledgerAccountId: accountId, transaction: { is: { status: "POSTED" } } },
            _sum: { amountMinor: true },
          });
          const account = await tx.ledgerAccount.findUniqueOrThrow({
            where: { id: accountId },
            select: { normalSide: true },
          });
          let balance = 0n;
          for (const group of prior) {
            const amount = group._sum.amountMinor ?? 0n;
            balance += group.side === account.normalSide ? amount : -amount;
          }
          userBalances.set(accountId, balance);
        }
        const priorBalance = userBalances.get(accountId)!;
        const delta = line.side === line.normalSide ? line.amountMinor : -line.amountMinor;
        userBalances.set(accountId, priorBalance + delta);
      }

      if ([...userBalances.values()].some((balance) => balance < 0n)) {
        throw new ConflictError(
          "This ledger operation would make a customer or rider balance negative",
        );
      }

      await tx.ledgerTransaction.update({
        where: { id: transaction.id },
        data: { status: "POSTED" },
        select: { id: true, status: true },
      });
      return { id: transaction.id, status: "POSTED" as const };
    };
    try {
      if (transactionClient) return await runInTransaction(transactionClient);
      return await prisma.$transaction(runInTransaction, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error instanceof ConflictError) throw error;
      if (transactionClient) throw error;
      const isUniqueConflict =
        typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
      if (isUniqueConflict) {
        const existing = await prisma.ledgerTransaction.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
          select: { id: true, status: true, metadata: true },
        });
        const stored = existing?.metadata as { requestFingerprint?: unknown } | null;
        if (existing && stored?.requestFingerprint === inputFingerprint) {
          return { id: existing.id, status: existing.status };
        }
        throw new ConflictError("Ledger idempotency key conflicts with an existing transaction");
      }
      throw error;
    }
  }

  async getBalance(account: {
    ownerType: LedgerAccountOwnerType;
    ownerId?: string;
    category: LedgerAccountCategory;
    currency?: string;
  }): Promise<{ balanceMinor: bigint; currency: string }> {
    const currency = account.currency ?? "NGN";
    const code = accountCode(account, currency);
    const ledgerAccount = await prisma.ledgerAccount.findUnique({ where: { accountCode: code } });
    if (!ledgerAccount) return { balanceMinor: 0n, currency };
    const entries = await prisma.ledgerEntry.groupBy({
      by: ["side"],
      where: { ledgerAccountId: ledgerAccount.id, transaction: { is: { status: "POSTED" } } },
      _sum: { amountMinor: true },
    });
    const balanceMinor = entries.reduce((balance, entry) => {
      const amount = entry._sum.amountMinor ?? 0n;
      return balance + (entry.side === ledgerAccount.normalSide ? amount : -amount);
    }, 0n);
    return { balanceMinor, currency };
  }

  async getPostedTransaction(id: string) {
    const transaction = await prisma.ledgerTransaction.findUnique({
      where: { id },
      include: { entries: { include: { account: true }, orderBy: { createdAt: "asc" } } },
    });
    if (!transaction) throw new NotFoundError("Ledger transaction not found");
    return transaction;
  }

  async listOwnerEntries(ownerType: LedgerAccountOwnerType, ownerId: string, limit = 50) {
    const entries = await prisma.ledgerEntry.findMany({
      where: {
        account: { ownerType, ownerId },
        transaction: { is: { status: "POSTED" } },
      },
      include: {
        account: { select: { category: true, currency: true } },
        transaction: {
          select: { id: true, description: true, externalReference: true, createdAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(Math.trunc(limit), 1), 100),
    });
    return entries;
  }

  async compensate(transactionId: string, idempotencyKey: string, reason: string) {
    const original = await this.getPostedTransaction(transactionId);
    if (original.status !== "POSTED") {
      throw new ConflictError("Only posted ledger transactions can be compensated");
    }
    if (!reason.trim()) throw new ConflictError("A reason is required for a ledger compensation");
    return this.post({
      idempotencyKey,
      externalReference: original.externalReference ?? original.id,
      currency: original.currency,
      description: `Compensation for ${original.id}: ${reason.trim()}`,
      metadata: { compensatesTransactionId: original.id, reason: reason.trim() },
      entries: original.entries.map((entry) => ({
        ownerType: entry.account.ownerType,
        ...(entry.account.ownerId ? { ownerId: entry.account.ownerId } : {}),
        category: entry.account.category,
        normalSide: entry.account.normalSide,
        side: entry.side === "DEBIT" ? "CREDIT" : "DEBIT",
        amountMinor: entry.amountMinor,
      })),
    });
  }
}

export const ledgerService = new LedgerService();
