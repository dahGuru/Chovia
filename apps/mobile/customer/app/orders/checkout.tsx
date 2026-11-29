import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import type { MapClientConfig } from "@chovia/types";
import { ScreenHeader } from "../../components/AccountHeader";
import { Button } from "../../components/Button";
import { ChoviaMapView } from "../../components/ChoviaMapView";
import {
  BackIcon,
  CardIcon,
  ChevronRightIcon,
  ClockIcon,
  HomeTabIcon,
  PhoneIcon,
} from "../../components/Icons";
import { EmptyState, LoadingView } from "../../components/StateViews";
import {
  useAddresses,
  useCart,
  useCheckout,
  useClearCart,
  useInitializePayment,
  useVerifyPayment,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { locationService } from "../../services/locationService";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";

function createIdempotencyKey(): string {
  return `chovia-chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CustomerCheckoutScreen() {
  const user = useAuthStore((s) => s.user);
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);
  const { data: addresses, isLoading: loadingAddresses } = useAddresses();

  const activeAddress = useMemo(() => {
    if (!addresses || addresses.length === 0) return null;
    if (selectedAddressId) {
      const match = addresses.find((a) => a.id === selectedAddressId);
      if (match) return match;
    }
    return addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
  }, [addresses, selectedAddressId]);

  const { data: cart, isLoading: loadingCart } = useCart(activeAddress?.id ?? null);

  const checkoutMutation = useCheckout();
  const clearCart = useClearCart();
  const initializePayment = useInitializePayment();
  const verifyPayment = useVerifyPayment();

  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<{
    orderId: string;
    orderNumber: string;
    reference: string;
    authorizationUrl: string;
    amountFormatted: string;
  } | null>(null);

  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());

  useEffect(() => {
    void locationService.getMapConfig().then(setMapConfig).catch(() => undefined);
  }, []);

  const handlePlaceOrder = async () => {
    if (!activeAddress) {
      Alert.alert("Delivery address required", "Please add or select a delivery address first.");
      return;
    }
    if (!cart || cart.itemCount === 0) {
      Alert.alert("Cart is empty", "Please add items to your cart before checking out.");
      return;
    }

    setErrorMsg(null);
    try {
      const order = await checkoutMutation.mutateAsync({
        addressId: activeAddress.id,
        idempotencyKey: idempotencyKeyRef.current,
        notes: notes.trim() || undefined,
      });

      const paymentInit = await initializePayment.mutateAsync({
        orderId: order.id,
      });

      setPendingPayment({
        orderId: order.id,
        orderNumber: order.orderNumber,
        reference: paymentInit.reference,
        authorizationUrl: paymentInit.authorizationUrl,
        amountFormatted: paymentInit.amountFormatted,
      });

      const canOpen = await Linking.canOpenURL(paymentInit.authorizationUrl);
      if (canOpen) {
        await Linking.openURL(paymentInit.authorizationUrl);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Checkout failed. Please review your details and try again."
      );
    }
  };

  const handleVerifyPayment = async () => {
    if (!pendingPayment) return;
    setErrorMsg(null);
    try {
      const result = await verifyPayment.mutateAsync(pendingPayment.reference);
      if (result.status === "SUCCESS") {
        idempotencyKeyRef.current = createIdempotencyKey();
        router.replace({
          pathname: "/orders/success",
          params: { orderId: pendingPayment.orderId },
        });
      } else if (result.status === "PENDING") {
        Alert.alert(
          "Payment still pending",
          "Paystack has not confirmed this transaction yet. Complete payment in your browser and tap Verify again."
        );
      } else {
        setErrorMsg(
          `Payment ${result.status.toLowerCase()}. You can retry payment from your order details.`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Unable to verify payment status with server."
      );
    }
  };

  if (loadingAddresses || loadingCart) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Checkout" />
        <LoadingView label="Preparing checkout..." />
      </SafeAreaView>
    );
  }

  if (pendingPayment) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
        <ScreenHeader title="Complete Payment" />
        <View className="flex-1 justify-center px-5">
          <View style={styles.card} className="gap-4 p-6">
            <Text className="font-manrope-bold text-[20px] text-chovia-deep">
              Order #{pendingPayment.orderNumber}
            </Text>
            <Text className="font-manrope text-[14px] leading-[21px] text-chovia-muted">
              Complete your Paystack payment of{" "}
              <Text className="font-manrope-bold text-chovia-deep">
                {pendingPayment.amountFormatted}
              </Text>{" "}
              in your browser, then tap Verify Payment below so the server confirms your order.
            </Text>
            <Text className="font-manrope text-[12px] text-chovia-subtle">
              Reference: {pendingPayment.reference}
            </Text>

            {errorMsg && (
              <View className="rounded-[12px] border border-red-200 bg-red-50 p-3">
                <Text className="font-manrope text-[13px] text-chovia-error">{errorMsg}</Text>
              </View>
            )}

            <Button
              label="Verify Payment Status"
              onPress={() => void handleVerifyPayment()}
              loading={verifyPayment.isPending}
            />
            <Button
              label="Open Paystack Checkout Again"
              variant="secondary"
              onPress={() => void Linking.openURL(pendingPayment.authorizationUrl)}
            />
            <Button
              label="View Order Details"
              variant="text"
              onPress={() => router.replace(`/orders/${pendingPayment.orderId}`)}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (!cart || cart.itemCount === 0) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Checkout" />
        <View className="px-5 pt-8">
          <EmptyState
            title="Nothing to check out"
            description="Your cart is empty."
            actionLabel="Browse Restaurants"
            onAction={() => router.replace("/(tabs)")}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      {/* Top Header matching Figma 12:611 */}
      <View className="flex-row items-center justify-between px-5 pb-4 pt-2">
        <TouchableOpacity
          onPress={() => router.back()}
          activeOpacity={0.75}
          style={styles.circleBtn}
          accessibilityLabel="Go back"
        >
          <BackIcon size={20} color={COLORS.deep} />
        </TouchableOpacity>
        <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
          Checkout
        </Text>
        <TouchableOpacity
          onPress={() =>
            Alert.alert("Clear cart?", "Remove all items from your current cart?", [
              { text: "Cancel", style: "cancel" },
              {
                text: "Clear",
                style: "destructive",
                onPress: () => {
                  void clearCart.mutateAsync().then(() => {
                    router.replace("/(tabs)/orders");
                  });
                },
              },
            ])
          }
          disabled={clearCart.isPending}
          activeOpacity={0.75}
          className="px-2 py-1"
          accessibilityLabel="Clear cart"
        >
          <Text className="font-manrope-medium text-[13px] text-chovia-error">
            {clearCart.isPending ? "..." : "Clear"}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        className="flex-1 px-5"
        contentContainerClassName="pb-6 gap-5"
        showsVerticalScrollIndicator={false}
      >
        {errorMsg && (
          <View className="rounded-[12px] border border-red-200 bg-red-50 p-3.5">
            <Text className="font-manrope-medium text-[13px] text-chovia-error">{errorMsg}</Text>
          </View>
        )}

        {/* Map Preview + Edit Pin */}
        <View className="relative h-[132px] w-full overflow-hidden rounded-[16px] bg-chovia-card">
          {activeAddress ? (
            <ChoviaMapView
              config={mapConfig}
              center={{
                latitude: activeAddress.latitude,
                longitude: activeAddress.longitude,
              }}
              zoom={15}
              markers={[
                {
                  id: "dropoff",
                  latitude: activeAddress.latitude,
                  longitude: activeAddress.longitude,
                  title: activeAddress.label,
                  subtitle: activeAddress.addressText,
                  kind: "customer",
                },
              ]}
              height={132}
            />
          ) : (
            <View className="flex-1 items-center justify-center bg-[#ECEAE4]">
              <Text className="font-manrope-medium text-[13px] text-chovia-muted">
                Select a delivery address to preview pin
              </Text>
            </View>
          )}
          <TouchableOpacity
            onPress={() => router.push("/profile/addresses")}
            activeOpacity={0.85}
            style={styles.editPinBtn}
          >
            <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-deep">
              Edit Pin
            </Text>
          </TouchableOpacity>
        </View>

        {/* Address, Phone & Delivery Time Card */}
        <View style={styles.card} className="gap-4 p-3">
          <TouchableOpacity
            onPress={() => router.push("/profile/addresses")}
            activeOpacity={0.75}
            className="flex-row items-center justify-between"
          >
            <View className="flex-1 flex-row items-center gap-3 pr-2">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                <HomeTabIcon size={20} color={COLORS.deep} />
              </View>
              <View className="flex-1">
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  {activeAddress ? activeAddress.label : "Select Address"}
                </Text>
                <Text
                  numberOfLines={1}
                  className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted"
                >
                  {activeAddress ? activeAddress.addressText : "Tap to choose drop-off address"}
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={16} color={COLORS.deep} />
          </TouchableOpacity>

          <View className="h-[1px] w-full bg-chovia-border" />

          <TouchableOpacity
            onPress={() => router.push("/profile/edit")}
            activeOpacity={0.75}
            className="flex-row items-center justify-between"
          >
            <View className="flex-1 flex-row items-center gap-3 pr-2">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                <PhoneIcon size={20} color={COLORS.deep} />
              </View>
              <View className="flex-1">
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  Phone
                </Text>
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {user?.phone || "Add phone number"}
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={16} color={COLORS.deep} />
          </TouchableOpacity>

          <View className="h-[1px] w-full bg-chovia-border" />

          <View className="flex-row items-center justify-between">
            <View className="flex-1 flex-row items-center gap-3 pr-2">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                <ClockIcon size={20} color={COLORS.deep} />
              </View>
              <View className="flex-1">
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  Delivery Time
                </Text>
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  30-45 mins
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={16} color={COLORS.deep} />
          </View>
        </View>

        {/* Payment Card — ONLY Paystack available */}
        <View style={styles.card} className="px-3 py-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-3">
              <View className="h-8 w-8 items-center justify-center rounded-[8px] bg-emerald-50">
                <CardIcon size={18} color={COLORS.primary} />
              </View>
              <View>
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  Paystack
                </Text>
                <Text className="font-manrope-medium text-[12px] text-chovia-muted">
                  Card, Bank Transfer, or USSD
                </Text>
              </View>
            </View>
            <View className="h-4 w-4 items-center justify-center rounded-full border-[1.5px] border-chovia-green">
              <View className="h-2 w-2 rounded-full bg-chovia-green" />
            </View>
          </View>
        </View>

        {/* Delivery Note */}
        <View style={styles.card} className="gap-2 p-3">
          <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
            Delivery Note (Optional)
          </Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            maxLength={255}
            placeholder="Gate code, landmark, or drop-off note..."
            placeholderTextColor={COLORS.subtle}
            className="rounded-[12px] bg-chovia-background px-3 py-2.5 font-manrope text-[13px] text-chovia-deep"
          />
        </View>
      </ScrollView>

      {/* Bottom Total & Place Order Bar matching Figma 1:2518 */}
      <View style={styles.bottomBar}>
        <View className="flex-row items-center justify-between">
          <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
            Total
          </Text>
          <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
            {cart.pricing.totalFormatted}
          </Text>
        </View>
        <View className="mt-4">
          <Button
            label="Place Order"
            onPress={() => void handlePlaceOrder()}
            disabled={!activeAddress}
            loading={checkoutMutation.isPending || initializePayment.isPending}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 99,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 3,
    elevation: 2,
  },
  editPinBtn: {
    position: "absolute",
    alignSelf: "center",
    bottom: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 99,
    paddingHorizontal: 14,
    paddingVertical: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 4,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  bottomBar: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
});
