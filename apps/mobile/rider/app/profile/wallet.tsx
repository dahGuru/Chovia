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

export default function RiderWalletScreen() {
  const authenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const addIdempotencyKey = useRef<string | null>(null);
  const withdrawalIdempotencyKey = useRef<string | null>(null);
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
  const banks = useQuery({
    queryKey: ["wallet", "banks"],
    queryFn: walletService.getBanks,
    enabled: authenticated,
  });
  const refresh = async () => {
    await Promise.all([summary.refetch(), accounts.refetch(), transactions.refetch()]);
  };
  const refreshWallet = async () => {
    await queryClient.invalidateQueries({ queryKey: ["wallet"] });
  };
  const addBank = useMutation({
    mutationFn: () => {
      addIdempotencyKey.current ??= requestKey();
      return walletService.addAccount(bankCode, accountNumber, addIdempotencyKey.current);
    },
    onSuccess: async (result) => {
      addIdempotencyKey.current = null;
      setAccountNumber("");
      await refreshWallet();
      Alert.alert(
        "Bank verified",
        `${result.bankName} · ${result.accountNumber}\n${result.accountName ?? ""}`,
      );
    },
    onError: (error) => Alert.alert("Could not verify bank", normalizeApiError(error).message),
  });
  const withdraw = useMutation({
    mutationFn: () => {
      withdrawalIdempotencyKey.current ??= requestKey();
      return walletService.withdraw(
        accountId,
        amountToMinor(amount)!,
        withdrawalIdempotencyKey.current,
      );
    },
    onSuccess: async (result) => {
      withdrawalIdempotencyKey.current = null;
      setAmount("");
      await refreshWallet();
      Alert.alert(
        "Withdrawal submitted",
        `Status: ${result.status}. Track progress in withdrawal history.`,
      );
    },
    onError: (error) => Alert.alert("Withdrawal not submitted", normalizeApiError(error).message),
  });
  if (!authenticated)
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <EmptyState
          title="Rider wallet"
          description="Log in to view your earnings, verified bank accounts, and withdrawals."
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
  const minorAmount = amountToMinor(amount);
  const selectedBank = banks.data?.find((bank) => bank.code === bankCode);
  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="gap-4 pb-10 pt-4"
        refreshControl={
          <RefreshControl refreshing={summary.isRefetching} onRefresh={() => void refresh()} />
        }
      >
        <Text className="font-manrope-bold text-[24px] text-chovia-deep">Rider Wallet</Text>
        <View className="gap-2 rounded-[20px] bg-chovia-green p-5">
          <Text className="font-manrope-semibold text-[12px] text-white/80">
            TOTAL ASSIGNED EARNINGS
          </Text>
          <Text className="font-manrope-bold text-[32px] text-white">
            {formatNairaFromMinor(summary.data?.totalEarningsMinor ?? 0)}
          </Text>
          <Text className="font-manrope text-[12px] text-white/85">
            Available {formatNairaFromMinor(summary.data?.availableMinor ?? 0)} · pending{" "}
            {formatNairaFromMinor(summary.data?.pendingMinor ?? 0)}
          </Text>
        </View>
        <View className="rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-chovia-deep">Withdrawal balances</Text>
          <Text className="mt-2 font-manrope text-chovia-muted">
            Reserved: {formatNairaFromMinor(summary.data?.reservedMinor ?? 0)}
          </Text>
          <Text className="font-manrope text-chovia-muted">
            Withdrawn: {formatNairaFromMinor(summary.data?.withdrawnMinor ?? 0)}
          </Text>
        </View>
        <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Verified bank accounts
          </Text>
          {(accounts.data ?? []).map((account) => (
            <Pressable
              key={account.id}
              accessibilityRole="button"
              onPress={() => setAccountId(account.id)}
              className={`rounded-[12px] border p-3 ${accountId === account.id ? "border-chovia-green" : "border-chovia-border"}`}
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
            onPress={() => setPickerOpen(true)}
            className="rounded-[12px] border border-chovia-border p-3"
          >
            <Text className="font-manrope text-chovia-deep">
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
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-3 font-manrope"
          />
          <Pressable
            accessibilityRole="button"
            disabled={addBank.isPending || !bankCode || accountNumber.length !== 10}
            onPress={() => addBank.mutate()}
            className="items-center rounded-[12px] bg-chovia-green p-3"
          >
            <Text className="font-manrope-semibold text-white">
              {addBank.isPending ? "Verifying…" : "Verify and add bank"}
            </Text>
          </Pressable>
          {addBank.isError && (
            <Text accessibilityRole="alert" className="font-manrope text-[12px] text-chovia-error">
              {normalizeApiError(addBank.error).message}
            </Text>
          )}
        </View>
        <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
          <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
            Request withdrawal
          </Text>
          <Text className="font-manrope text-[12px] text-chovia-muted">
            Only available earnings from completed deliveries can be withdrawn.
          </Text>
          <TextInput
            accessibilityLabel="Withdrawal amount in naira"
            keyboardType="decimal-pad"
            value={amount}
            onChangeText={setAmount}
            placeholder="Amount in naira"
            className="rounded-[12px] border border-chovia-border bg-white px-3 py-3 font-manrope"
          />
          <Pressable
            accessibilityRole="button"
            disabled={
              withdraw.isPending ||
              !accountId ||
              minorAmount === null ||
              minorAmount > (summary.data?.availableMinor ?? 0)
            }
            onPress={() => withdraw.mutate()}
            className="items-center rounded-[12px] bg-chovia-green p-3"
          >
            <Text className="font-manrope-semibold text-white">
              {withdraw.isPending ? "Submitting…" : "Withdraw"}
            </Text>
          </Pressable>
          {withdraw.isError && (
            <Text accessibilityRole="alert" className="font-manrope text-[12px] text-chovia-error">
              {normalizeApiError(withdraw.error).message}
            </Text>
          )}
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
      <Modal visible={pickerOpen} animationType="slide" onRequestClose={() => setPickerOpen(false)}>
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
                    setBankCode(item.code);
                    setPickerOpen(false);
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
