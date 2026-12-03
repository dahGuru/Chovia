import { randomUUID } from "node:crypto";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { paystackService } from "../../integrations/paystack/paystack.service.js";
import { decryptSensitiveValue, encryptSensitiveValue } from "../../utils/encryption.js";
import { minorUnitsToSafeNumber, toMinorUnits } from "../../utils/money.js";
import { ledgerService } from "../ledger/ledger.service.js";
import { paymentsService } from "../payments/payments.service.js";

type OwnerType = "CUSTOMER" | "RIDER";
const AVAILABLE_CATEGORY = {
  CUSTOMER: "CUSTOMER_REFUND_AVAILABLE",
  RIDER: "RIDER_AVAILABLE",
} as const;

function safeBank(bank: {
  id: string;
  bankName: string;
  accountNumberLast4: string;
  verifiedAccountName: string | null;
  isDefault: boolean;
  status: string;
  createdAt: Date;
}) {
  return {
    id: bank.id,
    bankName: bank.bankName,
    accountNumber: `****${bank.accountNumberLast4}`,
    accountName: bank.verifiedAccountName,
    isDefault: bank.isDefault,
    status: bank.status,
    createdAt: bank.createdAt.toISOString(),
  };
}

export class WalletService {
  private async owner(userId: string, role: string): Promise<OwnerType> {
    if (role !== "CUSTOMER" && role !== "RIDER")
      throw new ForbiddenError("Wallet access is limited to customers and riders");
    if (role === "CUSTOMER") {
      if (!(await prisma.customerProfile.findUnique({ where: { userId }, select: { id: true } })))
        throw new ForbiddenError("Customer profile is required");
    } else if (
      !(await prisma.riderProfile.findUnique({ where: { userId }, select: { id: true } }))
    ) {
      throw new ForbiddenError("Rider profile is required");
    }
    return role;
  }

  async listBanks() {
    return paystackService.listNigerianBanks();
  }

  async addBankAccount(
    userId: string,
    role: string,
    input: { bankCode: string; accountNumber: string; idempotencyKey: string },
  ) {
    const ownerType = await this.owner(userId, role);
    const key = `${ownerType}:${userId}:${input.idempotencyKey}`;
    const prior = await prisma.bankAccount.findUnique({ where: { idempotencyKey: key } });
    if (prior) return safeBank(prior);
    const banks = await paystackService.listNigerianBanks();
    const bank = banks.find((item) => item.code === input.bankCode);
    if (!bank) throw new BadRequestError("Select a valid Nigerian bank");
    const resolved = await paystackService.resolveBankAccount(input.accountNumber, input.bankCode);
    const account = await prisma.bankAccount.create({
      data: {
        idempotencyKey: key,
        ownerType,
        ownerId: userId,
        bankName: bank.name,
        bankCode: input.bankCode,
        accountNumberCiphertext: encryptSensitiveValue(input.accountNumber),
        accountNumberLast4: input.accountNumber.slice(-4),
        verifiedAccountName: resolved.accountName,
      },
    });
    // Recipient creation can time out after Paystack accepts it. Keep the row pending
    // and never create a duplicate recipient on an idempotent retry.
    const recipient = await paystackService.createTransferRecipient({
      name: resolved.accountName,
      accountNumber: input.accountNumber,
      bankCode: input.bankCode,
    });
    const verified = await prisma.bankAccount.update({
      where: { id: account.id },
      data: {
        paystackRecipientCiphertext: encryptSensitiveValue(recipient.recipientCode),
        status: "VERIFIED",
        verifiedAt: new Date(),
      },
    });
    return safeBank(verified);
  }

  async listBankAccounts(userId: string, role: string) {
    const ownerType = await this.owner(userId, role);
    const rows = await prisma.bankAccount.findMany({
      where: { ownerType, ownerId: userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(safeBank);
  }

  async summary(userId: string, role: string) {
    const ownerType = await this.owner(userId, role);
    const [
      available,
      bonus,
      promotional,
      riderDeliveries,
      pendingDeliveries,
      withdrawals,
      activeWithdrawals,
      completedWithdrawals,
    ] = await Promise.all([
      ledgerService.getBalance({
        ownerType,
        ownerId: userId,
        category: AVAILABLE_CATEGORY[ownerType],
      }),
      ledgerService.getBalance({ ownerType, ownerId: userId, category: "CUSTOMER_BONUS" }),
      ledgerService.getBalance({ ownerType, ownerId: userId, category: "CUSTOMER_PROMO" }),
      ownerType === "RIDER"
        ? prisma.delivery.aggregate({
            where: { rider: { userId } },
            _sum: { riderEarnings: true },
          })
        : Promise.resolve({ _sum: { riderEarnings: null } }),
      ownerType === "RIDER"
        ? prisma.delivery.aggregate({
            where: { rider: { userId }, status: { in: ["ASSIGNED", "OUT_FOR_DELIVERY"] } },
            _sum: { riderEarnings: true },
          })
        : Promise.resolve({ _sum: { riderEarnings: null } }),
      prisma.withdrawalRequest.findMany({
        where: { ownerType, ownerId: userId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.withdrawalRequest.aggregate({
        where: {
          ownerType,
          ownerId: userId,
          status: { in: ["REQUESTED", "RESERVED", "PROCESSING", "RECONCILIATION_REQUIRED"] },
        },
        _sum: { amountMinor: true },
      }),
      prisma.withdrawalRequest.aggregate({
        where: { ownerType, ownerId: userId, status: "SUCCESSFUL" },
        _sum: { amountMinor: true },
      }),
    ]);
    const reservedMinor = activeWithdrawals._sum.amountMinor ?? 0n;
    return {
      currency: "NGN",
      availableMinor: minorUnitsToSafeNumber(available.balanceMinor),
      bonusMinor: minorUnitsToSafeNumber(bonus.balanceMinor),
      promotionalMinor: minorUnitsToSafeNumber(promotional.balanceMinor),
      totalEarningsMinor: minorUnitsToSafeNumber(
        toMinorUnits(riderDeliveries._sum.riderEarnings ?? "0"),
      ),
      pendingMinor:
        ownerType === "RIDER"
          ? minorUnitsToSafeNumber(toMinorUnits(pendingDeliveries._sum.riderEarnings ?? "0"))
          : 0,
      reservedMinor: minorUnitsToSafeNumber(reservedMinor),
      withdrawnMinor: minorUnitsToSafeNumber(completedWithdrawals._sum.amountMinor ?? 0n),
      withdrawals: withdrawals.map((w) => ({
        id: w.id,
        amountMinor: minorUnitsToSafeNumber(w.amountMinor),
        status: w.status,
        reference: w.reference,
        createdAt: w.createdAt.toISOString(),
        completedAt: w.completedAt?.toISOString() ?? null,
      })),
    };
  }

  async transactions(userId: string, role: string, limit = 50) {
    const ownerType = await this.owner(userId, role);
    const entries = await ledgerService.listOwnerEntries(ownerType, userId, limit);
    return entries.map((entry) => ({
      id: entry.id,
      transactionId: entry.transaction.id,
      category: entry.account.category,
      side: entry.side,
      amountMinor: minorUnitsToSafeNumber(entry.amountMinor),
      currency: entry.account.currency,
      description: entry.transaction.description,
      reference: entry.transaction.externalReference,
      createdAt: entry.createdAt.toISOString(),
    }));
  }

  async withdraw(
    userId: string,
    role: string,
    input: { bankAccountId: string; amountMinor: number; idempotencyKey: string },
  ) {
    const ownerType = await this.owner(userId, role);
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)
      throw new BadRequestError("Withdrawal amount must be a positive integer in minor units");
    const key = `${ownerType}:${userId}:${input.idempotencyKey}`;
    const existing = await prisma.withdrawalRequest.findUnique({ where: { idempotencyKey: key } });
    if (existing)
      return {
        id: existing.id,
        reference: existing.reference,
        amountMinor: minorUnitsToSafeNumber(existing.amountMinor),
        status: existing.status,
      };
    const category = AVAILABLE_CATEGORY[ownerType];
    const bank = await prisma.bankAccount.findFirst({
      where: {
        id: input.bankAccountId,
        ownerType,
        ownerId: userId,
        status: "VERIFIED",
        paystackRecipientCiphertext: { not: null },
      },
    });
    if (!bank?.paystackRecipientCiphertext)
      throw new NotFoundError("Verified bank account not found");
    const accountCode = `${ownerType}:${userId}:${category}:NGN`;
    const reference = `CHV-WDR-${randomUUID()}`;
    const request = await prisma.$transaction(
      async (tx) => {
        const walletAccount = await tx.ledgerAccount.findUnique({ where: { accountCode } });
        if (!walletAccount) throw new ConflictError("There is no withdrawable wallet balance");
        await tx.$queryRaw`SELECT id FROM ledger_accounts WHERE id = ${walletAccount.id}::uuid FOR UPDATE`;
        const row = await tx.withdrawalRequest.create({
          data: {
            ownerType,
            ownerId: userId,
            bankAccountId: bank.id,
            walletAccountId: walletAccount.id,
            amountMinor: BigInt(input.amountMinor),
            currency: "NGN",
            reference,
            idempotencyKey: key,
            status: "RESERVED",
          },
        });
        await ledgerService.post(
          {
            idempotencyKey: `withdrawal:${row.id}:reserve`,
            externalReference: reference,
            currency: "NGN",
            description: `Reserve ${ownerType.toLowerCase()} wallet funds for withdrawal`,
            metadata: { withdrawalId: row.id },
            entries: [
              {
                ownerType,
                ownerId: userId,
                category,
                normalSide: "CREDIT",
                side: "DEBIT",
                amountMinor: BigInt(input.amountMinor),
              },
              {
                ownerType: "PLATFORM",
                category: "PAYOUT_CLEARING",
                normalSide: "CREDIT",
                side: "CREDIT",
                amountMinor: BigInt(input.amountMinor),
              },
            ],
          },
          tx,
        );
        return row;
      },
      { isolationLevel: "Serializable" },
    );

    const processing = await prisma.withdrawalRequest.updateMany({
      where: { id: request.id, status: "RESERVED" },
      data: { status: "PROCESSING", processingAt: new Date() },
    });
    if (processing.count !== 1) {
      const current = await prisma.withdrawalRequest.findUniqueOrThrow({
        where: { id: request.id },
      });
      return {
        id: current.id,
        reference: current.reference,
        amountMinor: minorUnitsToSafeNumber(current.amountMinor),
        status: current.status,
      };
    }

    try {
      const result = await paystackService.initiateTransfer({
        recipientCode: decryptSensitiveValue(bank.paystackRecipientCiphertext),
        amountMinor: input.amountMinor,
        reference,
        reason: `CHOVIA wallet withdrawal ${request.id}`,
      });
      if (result.status === "success")
        await paymentsService.handleTransferWebhook("transfer.success", {
          reference,
          amount: result.amountMinor,
          currency: result.currency,
          status: result.status,
          transfer_code: result.transferCode,
          id: result.providerId,
        });
      else if (result.status === "failed")
        await paymentsService.handleTransferWebhook("transfer.failed", {
          reference,
          amount: result.amountMinor,
          currency: result.currency,
          status: result.status,
          transfer_code: result.transferCode,
          id: result.providerId,
        });
      else
        await prisma.withdrawalRequest.update({
          where: { id: request.id },
          data: { providerTransferCode: result.transferCode || null },
        });
    } catch {
      // An uncertain provider result must not release funds or trigger an unsafe retry.
      await prisma.withdrawalRequest.updateMany({
        where: { id: request.id, status: "PROCESSING" },
        data: { status: "RECONCILIATION_REQUIRED" },
      });
    }
    const result = await prisma.withdrawalRequest.findUniqueOrThrow({ where: { id: request.id } });
    return {
      id: result.id,
      reference: result.reference,
      amountMinor: minorUnitsToSafeNumber(result.amountMinor),
      status: result.status,
    };
  }
}

export const walletService = new WalletService();
