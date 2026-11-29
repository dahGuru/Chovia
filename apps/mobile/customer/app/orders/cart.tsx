import React, { useMemo } from "react";
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ScreenHeader } from "../../components/AccountHeader";
import {
  BackIcon,
  ChevronRightIcon,
  DiscountIcon,
  EditIcon,
  MinusIcon,
  PlusIcon,
  UserIcon,
} from "../../components/Icons";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useAddresses,
  useCart,
  useClearCart,
  useRemoveCartItem,
  useUpdateCartItem,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";
import fallbackDishImg from "../../assets/images/jollof_chicken.png";

export default function CustomerCartScreen() {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);

  const { data: addresses } = useAddresses();
  const effectiveAddressId = useMemo(() => {
    if (selectedAddressId) return selectedAddressId;
    return addresses?.find((a) => a.isDefault)?.id ?? addresses?.[0]?.id ?? null;
  }, [addresses, selectedAddressId]);

  const {
    data: cart,
    isLoading,
    isError,
    error,
    refetch,
  } = useCart(effectiveAddressId);

  const updateItem = useUpdateCartItem();
  const removeItem = useRemoveCartItem();
  const clearCart = useClearCart();

  if (!isAuthenticated) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Checkout" />
        <View className="px-5 pt-8">
          <EmptyState
            title="Sign in to view your cart"
            description="Log in to manage your items and check out."
            actionLabel="Log in"
            onAction={() => router.push("/(auth)/login")}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Checkout" />
        <LoadingView label="Loading cart..." />
      </SafeAreaView>
    );
  }

  if (isError) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Checkout" />
        <View className="px-5 pt-6">
          <ErrorState
            message={error instanceof ApiClientError ? error.message : "Failed to load cart."}
            onRetry={() => void refetch()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const hasUnavailableItems = (cart?.items ?? []).some((i) => i.availability === "UNAVAILABLE");
  const customerName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() || "Customer";

  const handleEditAction = () => {
    if (cart?.restaurantId) {
      router.push(`/restaurant/${cart.restaurantId}`);
      return;
    }
    Alert.alert("Clear cart?", "Remove all items from your current cart?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => void clearCart.mutate(),
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      {/* Top Header matching Figma 1:819 */}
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
        {cart && cart.itemCount > 0 ? (
          <TouchableOpacity
            onPress={handleEditAction}
            activeOpacity={0.75}
            style={styles.circleBtn}
            accessibilityLabel="Edit cart items"
          >
            <EditIcon size={18} color={COLORS.deep} />
          </TouchableOpacity>
        ) : (
          <View className="h-10 w-10" />
        )}
      </View>

      {!cart || cart.itemCount === 0 ? (
        <View className="flex-1 justify-center px-5">
          <EmptyState
            title="Your cart is empty"
            description="Explore local restaurants and add your favourite dishes to get started."
            actionLabel="Browse Restaurants"
            onAction={() => router.replace("/(tabs)")}
          />
        </View>
      ) : (
        <View className="flex-1">
          <ScrollView
            className="flex-1 px-5"
            contentContainerClassName="pb-6 pt-1 gap-4"
            showsVerticalScrollIndicator={false}
          >
            {hasUnavailableItems && (
              <View className="rounded-[12px] border border-amber-300 bg-amber-50 p-3.5">
                <Text className="font-manrope-medium text-[13px] text-amber-800">
                  One or more items in your cart are currently unavailable. Please remove them
                  before checking out.
                </Text>
              </View>
            )}

            {/* Cart Items Card */}
            <View style={styles.card} className="gap-4 px-3 py-4">
              <View className="flex-row items-center justify-between">
                <Text
                  numberOfLines={1}
                  className="flex-1 font-manrope-semibold text-[14px] text-chovia-deep"
                >
                  {cart.restaurantName || "Cart Items"}
                </Text>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert("Clear cart?", "Remove all items from your current cart?", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Clear",
                        style: "destructive",
                        onPress: () => void clearCart.mutate(),
                      },
                    ])
                  }
                  disabled={clearCart.isPending}
                  activeOpacity={0.75}
                >
                  <Text className="font-manrope-medium text-[13px] text-chovia-error">
                    {clearCart.isPending ? "Clearing..." : "Clear cart"}
                  </Text>
                </TouchableOpacity>
              </View>
              <View className="h-[1px] w-full bg-chovia-border" />
              {cart.items.map((item, idx) => (
                <React.Fragment key={item.id}>
                  {idx > 0 && <View className="h-[1px] w-full bg-chovia-border" />}
                  <View className="flex-row items-start gap-3">
                    <Image
                      source={item.imageUrl ? { uri: item.imageUrl } : fallbackDishImg}
                      className="h-[88px] w-[88px] rounded-[20px] bg-chovia-background"
                      resizeMode="cover"
                    />
                    <View className="flex-1 items-end justify-between gap-2">
                      <View className="w-full gap-1">
                        <View className="flex-row items-center justify-between gap-2">
                          <Text
                            numberOfLines={1}
                            className="flex-1 font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep"
                          >
                            {item.name}
                          </Text>
                          <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-deep">
                            {item.itemTotalFormatted}
                          </Text>
                        </View>
                        <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted">
                          {item.priceFormatted} each
                          {cart.restaurantName ? ` • ${cart.restaurantName}` : ""}
                        </Text>
                        {item.availability === "UNAVAILABLE" && (
                          <Text className="font-manrope-semibold text-[11px] text-chovia-error">
                            Currently unavailable
                          </Text>
                        )}
                      </View>

                      <View className="h-[30px] min-w-[81px] flex-row items-center justify-center gap-1 rounded-full bg-chovia-background px-1.5">
                        <TouchableOpacity
                          onPress={() => {
                            if (item.quantity <= 1) {
                              void removeItem.mutate(item.id);
                            } else {
                              void updateItem.mutate({
                                itemId: item.id,
                                quantity: item.quantity - 1,
                              });
                            }
                          }}
                          className="h-7 w-7 items-center justify-center"
                        >
                          <MinusIcon size={9} color={COLORS.deep} />
                        </TouchableOpacity>
                        <Text className="min-w-[16px] text-center font-manrope-medium text-[11px] text-chovia-deep">
                          {item.quantity}
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            void updateItem.mutate({
                              itemId: item.id,
                              quantity: item.quantity + 1,
                            })
                          }
                          disabled={item.availability === "UNAVAILABLE"}
                          className="h-7 w-7 items-center justify-center"
                        >
                          <PlusIcon size={9} color={COLORS.deep} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                </React.Fragment>
              ))}
            </View>

            {/* Recipient & Promo / Pricing Info Card */}
            <View style={styles.card} className="gap-4 p-3">
              <TouchableOpacity
                onPress={() => router.push("/profile/addresses")}
                activeOpacity={0.75}
                className="flex-row items-center justify-between"
              >
                <View className="flex-1 flex-row items-center gap-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                    <UserIcon size={20} color={COLORS.deep} />
                  </View>
                  <Text
                    numberOfLines={1}
                    className="flex-1 font-manrope-medium text-[14px] leading-[20px] text-chovia-muted"
                  >
                    Deliver to: {customerName}
                  </Text>
                </View>
                <ChevronRightIcon size={16} color={COLORS.deep} />
              </TouchableOpacity>

              <View className="h-[1px] w-full bg-chovia-border" />

              <View className="flex-row items-center justify-between">
                <View className="flex-1 flex-row items-center gap-3">
                  <View className="h-10 w-10 items-center justify-center rounded-full bg-chovia-background">
                    <DiscountIcon size={20} color={COLORS.primary} />
                  </View>
                  <Text
                    numberOfLines={1}
                    className="flex-1 font-manrope-medium text-[14px] leading-[20px] text-chovia-green"
                  >
                    Server-verified fees & Paystack ready
                  </Text>
                </View>
                <ChevronRightIcon size={16} color={COLORS.deep} />
              </View>
            </View>
          </ScrollView>

          {/* Sticky Bottom Checkout Summary Bar */}
          <View style={styles.bottomBar}>
            <View className="gap-2">
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  Checkout
                </Text>
                <Text className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep">
                  30-45 mins
                </Text>
              </View>
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  Subtotal
                </Text>
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {cart.pricing.subtotalFormatted}
                </Text>
              </View>
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  Delivery Fee
                </Text>
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {cart.pricing.deliveryFeeFormatted}
                </Text>
              </View>
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  Platform Fee
                </Text>
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {cart.pricing.platformFeeFormatted}
                </Text>
              </View>
              <View className="my-1 h-[1px] w-full bg-chovia-border" />
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
                  Total
                </Text>
                <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
                  {cart.pricing.totalFormatted}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => router.push("/orders/checkout")}
              disabled={hasUnavailableItems}
              activeOpacity={0.9}
              className={`mt-4 w-full items-center justify-center rounded-full py-3 ${
                hasUnavailableItems ? "bg-chovia-dotInactive" : "bg-chovia-green"
              }`}
            >
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-white">
                Continue
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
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
    paddingTop: 14,
    paddingBottom: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
});
