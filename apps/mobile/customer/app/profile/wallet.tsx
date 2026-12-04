import React, { useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import { useAuthStore } from "../../store/useAuthStore";
import { orderService } from "../../services/orderService";
import { walletService } from "../../services/walletService";
import { normalizeApiError } from "../../services/api";
import { formatNairaFromMinor, formatShortDate } from "../../utils/formatters";

function amountToMinor(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const amount = BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  const number = Number(amount);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function requestKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export default function CustomerWalletScreen() {
  const authenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const [bankPickerOpen, setBankPickerOpen] = useState(false);
  const [selectedBankCode, setSelectedBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [refundOrderId, setRefundOrderId] = useState("");
  const [refundAmountNaira, setRefundAmountNaira] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const addIdempotencyKey = useRef<string | null>(null);
  const withdrawalIdempotencyKey = useRef<string | null>(null);
  const refundIdempotencyKey = useRef<string | null>(null);
  const summary = useQuery({
    queryKey: ["wallet", "summary"],
    queryFn: walletService.getSummary,
    enabled: authenticated,
  });
  const accounts = useQuery({
    queryKey: ["wallet", "accounts"],
    queryFn: walletService.getAccounts,
    enabled: authenticated,
  });
  const transactions = useQuery({
    queryKey: ["wallet", "transactions"],
    queryFn: walletService.getTransactions,
    enabled: authenticated,
  });
  const bonuses = useQuery({
    queryKey: ["wallet", "bonuses"],
    queryFn: walletService.getBonuses,
    enabled: authenticated,
  });
  const walletRefunds = useQuery({
    queryKey: ["wallet", "refunds"],
    queryFn: walletService.getWalletRefunds,
    enabled: authenticated,
  });
  const banks = useQuery({
    queryKey: ["wallet", "banks"],
    queryFn: walletService.getBanks,
    enabled: authenticated,
  });
  const recentOrders = useQuery({
    queryKey: ["orders", "wallet-refund-candidates"],
    queryFn: () => orderService.list({ page: 1, limit: 15 }),
    enabled: authenticated,
  });
  const refresh = async () => {
    await Promise.all([
      summary.refetch(),
      accounts.refetch(),
      transactions.refetch(),
      bonuses.refetch(),
      walletRefunds.refetch(),
    ]);
  };
  const refreshKeys = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["wallet"] })]);
  };
  const addAccount = useMutation({
    mutationFn: () => {
      addIdempotencyKey.current ??= requestKey();
      return walletService.addAccount(selectedBankCode, accountNumber, addIdempotencyKey.current);
    },
    onSuccess: async (account) => {
      addIdempotencyKey.current = null;
      setAccountNumber("");
      await refreshKeys();
      Alert.alert(
        "Bank account verified",
        `${account.bankName} • ${account.accountNumber}\n${account.accountName ?? ""}`,
      );
    },
    onError: (error) => Alert.alert("Could not verify account", normalizeApiError(error).message),
  });
  const submitWalletRefund = useMutation({
    mutationFn: () => {
      const parsedMinor = amountToMinor(refundAmountNaira);
      if (!refundOrderId.trim() || parsedMinor === null || refundReason.trim().length < 5) {
        throw new Error("Select an order, enter a valid NGN amount, and provide a reason (min 5 chars).");
      }
      refundIdempotencyKey.current ??= requestKey();
      return walletService.requestWalletRefund(
        {
          orderId: refundOrderId.trim(),
          amountMinor: parsedMinor,
          reason: refundReason.trim(),
        },
        refundIdempotencyKey.current,
      );
    },
    onSuccess: async () => {
      refundIdempotencyKey.current = null;
      setRefundAmountNaira("");
      setRefundReason("");
      await refreshKeys();
      Alert.alert(
        "Refund request submitted",
        "Your wallet refund request has been submitted for admin approval.",
      );
    },
    onError: (error) => Alert.alert("Refund request failed", normalizeApiError(error).message),
  });
  const withdraw = useMutation({
    mutationFn: () => {
      withdrawalIdempotencyKey.current ??= requestKey();
      return walletService.withdraw(
        selectedAccountId,
        amountToMinor(withdrawAmount)!,
        withdrawalIdempotencyKey.current,
      );
    },
    onSuccess: async (result) => {
      withdrawalIdempotencyKey.current = null;
      setWithdrawAmount("");
      await refreshKeys();
      Alert.alert("Withdrawal requested", `Status: ${result.status}. You can track it below.`);
    },
    onError: (error) => Alert.alert("Withdrawal not submitted", normalizeApiError(error).message),
  });

  if (!authenticated)
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <EmptyState
          title="Customer wallet"
          description="Log in to view refunds, bank accounts, and withdrawals."
          actionLabel="Log in"
          onAction={() => router.push("/(auth)/login")}
        />
      </SafeAreaView>
    );
  if (summary.isLoading && !summary.data)
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <LoadingView label="Loading wallet..." />
      </SafeAreaView>
    );
  if (summary.isError && !summary.data)
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ErrorState
          message={normalizeApiError(summary.error).message}
          onRetry={() => void refresh()}
        />
      </SafeAreaView>
    );

  const selectedBank = banks.data?.find((bank) => bank.code === selectedBankCode);
  const amountMinor = amountToMinor(withdrawAmount);
  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="gap-4 pb-10 pt-4"
        refreshControl={
          <RefreshControl refreshing={summary.isRefetching} onRefresh={() => void refresh()} />
        }
      >
        <Text className="font-manrope-bold text-[24px] text-chovia-deep">Customer Wallet</Text>
        <View className="gap-2 rounded-[20px] bg-chovia-green p-5">
          <Text className="font-manrope-semibold text-[12px] text-white/80">
            WITHDRAWABLE REFUNDS
          </Text>
          <Text className="font-manrope-bold text-[32px] text-white">
            {formatNairaFromMinor(summary.data?.availableMinor ?? 0)}
          </Text>
          <Text className="font-manrope text-[12px] text-white/85">
            Only eligible cash refunds can be withdrawn.
          </Text>
        </View>
        <View className="gap-2 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[15px] text-chovia-deep">
            Non-withdrawable balances & expiry
          </Text>
          <Text className="font-manrope text-[13px] text-chovia-muted">
            Bonus balance:{" "}
            {formatNairaFromMinor(
              bonuses.data?.nonWithdrawableBalanceMinor ?? summary.data?.bonusMinor ?? 0,
            )}{" "}
            · non-withdrawable (checkout use only)
          </Text>
          <Text className="font-manrope text-[13px] text-chovia-muted">
            Promotional balance: {formatNairaFromMinor(summary.data?.promotionalMinor ?? 0)} ·
            non-withdrawable
          </Text>
          {(bonuses.data?.activeGrants ?? []).map((grant) => (
            <View key={grant.id} className="mt-1 rounded-[10px] border border-chovia-border p-2.5">
              <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                {formatNairaFromMinor(grant.remainingMinor)} remaining ({grant.grantReference})
              </Text>
              <Text className="font-manrope text-[11px] text-chovia-muted">
                {grant.reason} · Expires {formatShortDate(grant.expiresAt)}
              </Text>
            </View>
          ))}
        </View>
        {(walletRefunds.data?.length ?? 0) > 0 && (
          <View className="gap-2 rounded-[16px] bg-chovia-card p-4">
            <Text className="font-manrope-semibold text-[15px] text-chovia-deep">
              Wallet refund requests
            </Text>
            {(walletRefunds.data ?? []).map((refund) => (
              <View
                key={refund.id}
                className="flex-row items-center justify-between border-t border-chovia-border pt-2"
              >
                <View className="flex-1 pr-2">
                  <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                    {refund.orderNumber ? `Order #${refund.orderNumber}` : refund.orderId}
                  </Text>
                  <Text className="font-manrope text-[11px] text-chovia-muted">
                    {refund.status} · {refund.reason}
                  </Text>
                </View>
                <Text className="font-manrope-bold text-[13px] text-chovia-green">
                  {formatNairaFromMinor(refund.amountMinor)}
                </Text>
              </View>
            ))}
          </View>
        )}
        <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Verified bank accounts
          </Text>
          {(accounts.data ?? []).map((account) => (
            <Pressable
              key={account.id}
              accessibilityRole="button"
              onPress={() => setSelectedAccountId(account.id)}
              className={`rounded-[12px] border p-3 ${selectedAccountId === account.id ? "border-chovia-green" : "border-chovia-border"}`}
            >
              <Text className="font-manrope-semibold text-chovia-deep">
                {account.bankName} · {account.accountNumber}
              </Text>
              <Text className="font-manrope text-[12px] text-chovia-muted">
                {account.accountName ?? "Verification pending"} · {account.status}
              </Text>
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => setBankPickerOpen(true)}
            className="rounded-[12px] border border-chovia-border px-3 py-3"
          >
            <Text className="font-manrope text-[14px] text-chovia-deep">
              {selectedBank?.name ?? "Choose a bank"}
            </Text>
          </Pressable>
          <TextInput
            accessibilityLabel="Ten digit Nigerian bank account number"
            keyboardType="number-pad"
            maxLength={10}
            value={accountNumber}
            onChangeText={setAccountNumber}
            placeholder="10 digit account number"
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-3 font-manrope text-[14px]"
          />
          <Pressable
            accessibilityRole="button"
            disabled={addAccount.isPending || !selectedBankCode || accountNumber.length !== 10}
            onPress={() => addAccount.mutate()}
            className="items-center rounded-[12px] bg-chovia-green px-4 py-3 opacity-100"
          >
            <Text className="font-manrope-semibold text-white">
              {addAccount.isPending ? "Verifying…" : "Verify and add bank"}
            </Text>
          </Pressable>
          {addAccount.isError && (
            <Text accessibilityRole="alert" className="font-manrope text-[12px] text-chovia-error">
              {normalizeApiError(addAccount.error).message}
            </Text>
          )}
        </View>
        <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Withdraw cash refund
          </Text>
          <Text className="font-manrope text-[12px] text-chovia-muted">
            Withdrawals use your available refund balance. Bonuses and promotions cannot be
            withdrawn.
          </Text>
          <TextInput
            accessibilityLabel="Withdrawal amount in naira"
            keyboardType="decimal-pad"
            value={withdrawAmount}
            onChangeText={setWithdrawAmount}
            placeholder="Amount in naira"
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-3 font-manrope text-[14px]"
          />
          <Pressable
            accessibilityRole="button"
            disabled={
              withdraw.isPending ||
              !selectedAccountId ||
              amountMinor === null ||
              amountMinor > (summary.data?.availableMinor ?? 0)
            }
            onPress={() => withdraw.mutate()}
            className="items-center rounded-[12px] bg-chovia-green px-4 py-3"
          >
            <Text className="font-manrope-semibold text-white">
              {withdraw.isPending ? "Submitting…" : "Request withdrawal"}
            </Text>
          </Pressable>
          {withdraw.isError && (
            <Text accessibilityRole="alert" className="font-manrope text-[12px] text-chovia-error">
              {normalizeApiError(withdraw.error).message}
            </Text>
          )}
        </View>
        <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Request Refund to Wallet
          </Text>
          <Text className="font-manrope text-[12px] text-chovia-muted">
            Select a paid order to request a cash refund into your CHOVIA wallet (subject to admin approval).
          </Text>
          {(recentOrders.data ?? []).length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-row gap-2">
              {(recentOrders.data ?? []).slice(0, 6).map((ord) => {
                const selected = refundOrderId === ord.id;
                return (
                  <Pressable
                    key={ord.id}
                    onPress={() => {
                      setRefundOrderId(ord.id);
                      if (!refundAmountNaira) {
                        setRefundAmountNaira((ord.totalAmountMinor / 100).toFixed(2));
                      }
                    }}
                    className={`mr-2 rounded-[12px] border px-3 py-2 ${
                      selected
                        ? "border-chovia-green bg-emerald-50"
                        : "border-chovia-border bg-white"
                    }`}
                  >
                    <Text className="font-manrope-semibold text-[12px] text-chovia-deep">
                      #{ord.orderNumber}
                    </Text>
                    <Text className="font-manrope text-[11px] text-chovia-muted">
                      {ord.totalAmountFormatted}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          <TextInput
            accessibilityLabel="Order ID for wallet refund"
            value={refundOrderId}
            onChangeText={setRefundOrderId}
            placeholder="Order ID (UUID)"
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-2.5 font-manrope text-[13px]"
          />
          <TextInput
            accessibilityLabel="Refund amount in naira"
            keyboardType="decimal-pad"
            value={refundAmountNaira}
            onChangeText={setRefundAmountNaira}
            placeholder="Refund amount in Naira"
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-2.5 font-manrope text-[13px]"
          />
          <TextInput
            accessibilityLabel="Reason for wallet refund"
            value={refundReason}
            onChangeText={setRefundReason}
            placeholder="Reason (minimum 5 characters)..."
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-2.5 font-manrope text-[13px]"
          />
          <Pressable
            accessibilityRole="button"
            disabled={
              submitWalletRefund.isPending ||
              !refundOrderId.trim() ||
              amountToMinor(refundAmountNaira) === null ||
              refundReason.trim().length < 5
            }
            onPress={() => submitWalletRefund.mutate()}
            className="items-center rounded-[12px] bg-chovia-green px-4 py-3"
          >
            <Text className="font-manrope-semibold text-white">
              {submitWalletRefund.isPending ? "Submitting…" : "Submit refund request"}
            </Text>
          </Pressable>
        </View>
        <View className="gap-2 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Withdrawal history
          </Text>
          {(summary.data?.withdrawals ?? []).length === 0 ? (
            <Text className="font-manrope text-[13px] text-chovia-muted">No withdrawals yet.</Text>
          ) : (
            summary.data!.withdrawals.map((item) => (
              <View
                key={item.id}
                className="flex-row justify-between border-b border-chovia-border py-2"
              >
                <View>
                  <Text className="font-manrope-semibold text-chovia-deep">
                    {formatNairaFromMinor(item.amountMinor)}
                  </Text>
                  <Text className="font-manrope text-[11px] text-chovia-muted">
                    {formatShortDate(item.createdAt)} · {item.reference}
                  </Text>
                </View>
                <Text className="font-manrope-semibold text-chovia-green">
                  {item.status.replaceAll("_", " ")}
                </Text>
              </View>
            ))
          )}
        </View>
        <View className="gap-2 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Wallet activity
          </Text>
          {(transactions.data ?? []).slice(0, 20).map((item) => (
            <View
              key={item.id}
              className="flex-row justify-between border-b border-chovia-border py-2"
            >
              <View className="flex-1 pr-3">
                <Text className="font-manrope-semibold text-chovia-deep">{item.description}</Text>
                <Text className="font-manrope text-[11px] text-chovia-muted">
                  {formatShortDate(item.createdAt)} · {item.category.replaceAll("_", " ")}
                </Text>
              </View>
              <Text className="font-manrope-semibold text-chovia-deep">
                {item.side === "CREDIT" ? "+" : "−"}
                {formatNairaFromMinor(item.amountMinor)}
              </Text>
            </View>
          ))}
          {(transactions.data ?? []).length === 0 && (
            <Text className="font-manrope text-[13px] text-chovia-muted">
              No wallet activity yet.
            </Text>
          )}
        </View>
      </ScrollView>
      <Modal
        visible={bankPickerOpen}
        animationType="slide"
        onRequestClose={() => setBankPickerOpen(false)}
      >
        <SafeAreaView className="flex-1 bg-chovia-background px-5 pt-4">
          <Text className="mb-3 font-manrope-bold text-[20px] text-chovia-deep">
            Choose your bank
          </Text>
          {banks.isLoading ? (
            <LoadingView label="Loading banks..." />
          ) : (
            <FlatList
              data={banks.data ?? []}
              keyExtractor={(item, index) => `${item.code}-${index}`}
              renderItem={({ item }) => (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedBankCode(item.code);
                    setBankPickerOpen(false);
                  }}
                  className="border-b border-chovia-border py-4"
                >
                  <Text className="font-manrope text-[15px] text-chovia-deep">{item.name}</Text>
                </Pressable>
              )}
            />
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
