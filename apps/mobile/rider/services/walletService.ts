import { api } from "./api";

export interface WalletBank {
  name: string;
  code: string;
}
export interface WalletBankAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountName: string | null;
  status: string;
  isDefault: boolean;
  createdAt: string;
}
export interface WalletSummary {
  currency: "NGN";
  availableMinor: number;
  bonusMinor: number;
  promotionalMinor: number;
  totalEarningsMinor: number;
  pendingMinor: number;
  reservedMinor: number;
  withdrawnMinor: number;
  withdrawals: {
    id: string;
    amountMinor: number;
    status: string;
    reference: string;
    createdAt: string;
    completedAt: string | null;
  }[];
}
export interface WalletTransaction {
  id: string;
  transactionId: string;
  category: string;
  side: "DEBIT" | "CREDIT";
  amountMinor: number;
  currency: string;
  description: string;
  reference: string | null;
  createdAt: string;
}

export const walletService = {
  async getBanks() {
    return (await api.get<{ banks: WalletBank[] }>("/wallet/banks")).data.banks;
  },
  async getAccounts() {
    return (await api.get<{ accounts: WalletBankAccount[] }>("/wallet/bank-accounts")).data
      .accounts;
  },
  async getSummary() {
    return (await api.get<WalletSummary>("/wallet/summary")).data;
  },
  async getTransactions() {
    return (await api.get<{ transactions: WalletTransaction[] }>("/wallet/transactions")).data
      .transactions;
  },
  async addAccount(bankCode: string, accountNumber: string, idempotencyKey: string) {
    return (
      await api.post<WalletBankAccount>(
        "/wallet/bank-accounts",
        { bankCode, accountNumber },
        { headers: { "Idempotency-Key": idempotencyKey } },
      )
    ).data;
  },
  async withdraw(bankAccountId: string, amountMinor: number, idempotencyKey: string) {
    return (
      await api.post<{ id: string; status: string; amountMinor: number; reference: string }>(
        "/wallet/withdrawals",
        { bankAccountId, amountMinor },
        { headers: { "Idempotency-Key": idempotencyKey } },
      )
    ).data;
  },
};
