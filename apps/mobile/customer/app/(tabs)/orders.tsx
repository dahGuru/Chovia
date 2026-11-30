import React, { useMemo, useState } from "react";
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { CloseIcon, MinusIcon, PlusIcon, SearchIcon } from "../../components/Icons";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useAddresses,
  useCart,
  useClearCart,
  useOrders,
  useRemoveCartItem,
  useUpdateCartItem,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { getOrderStatusMeta } from "../../utils/formatters";
import { COLORS } from "../../utils/theme";
import fallbackDishImg from "../../assets/images/jollof_chicken.png";

export default function CustomerOrdersScreen() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllOrders, setShowAllOrders] = useState(false);

  const { data: addresses } = useAddresses();
  const effectiveAddressId = useMemo(() => {
    if (selectedAddressId) return selectedAddressId;
    return addresses?.find((a) => a.isDefault)?.id ?? addresses?.[0]?.id ?? null;
  }, [addresses, selectedAddressId]);

  const { data: cart } = useCart(effectiveAddressId);
  const updateCartItem = useUpdateCartItem();
  const removeCartItem = useRemoveCartItem();
  const clearCart = useClearCart();

  const handleClearCart = () => {
    Alert.alert("Clear cart?", "Remove all items from your current cart?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Clear",
        style: "destructive",
        onPress: () => void clearCart.mutate(),
      },
    ]);
  };

  const { data: orders, isLoading, isError, error, refetch, isRefetching } = useOrders();

  const visibleOrders = useMemo(() => {
    const list = orders ?? [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (o) =>
            o.restaurantName.toLowerCase().includes(q) ||
            o.orderNumber.toLowerCase().includes(q) ||
            o.items.some((i) => i.itemName.toLowerCase().includes(q))
        )
      : list;
    return showAllOrders ? filtered : filtered.slice(0, 6);
  }, [orders, searchQuery, showAllOrders]);

  if (!isAuthenticated) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
        <View className="flex-1 justify-center px-5">
          <EmptyState
            title="Track your orders"
            description="Sign in to view your active deliveries and order history."
            actionLabel="Log in"
            onAction={() => router.push("/(auth)/login")}
          />
        </View>
      </SafeAreaView>
    );
  }

  const primaryCartItem = cart?.items[0] ?? null;

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-5 pb-8 pt-2 gap-5"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => void refetch()}
            tintColor={COLORS.primary}
          />
        }
      >
        {/* Top Bar */}
        <View className="flex-row items-center justify-between">
          <Text className="font-manrope-semibold text-[18px] leading-[24px] text-chovia-deep">
            My Orders
          </Text>
          <TouchableOpacity
            onPress={() => {
              if (showSearch) {
                setSearchQuery("");
                setShowSearch(false);
              } else {
                setShowSearch(true);
              }
            }}
            activeOpacity={0.75}
            style={styles.circleBtn}
            accessibilityLabel="Search orders"
          >
            {showSearch ? (
              <CloseIcon size={18} color={COLORS.deep} />
            ) : (
              <SearchIcon size={20} color={COLORS.deep} />
            )}
          </TouchableOpacity>
        </View>

        {showSearch && (
          <View style={styles.searchBar} className="flex-row items-center gap-2.5 px-3.5 py-2.5">
            <SearchIcon size={18} color={COLORS.subtle} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search orders or restaurants..."
              placeholderTextColor={COLORS.subtle}
              autoFocus
              className="flex-1 font-manrope text-[14px] text-chovia-deep"
            />
          </View>
        )}

        {/* Active Cart Order Summary Card */}
        {cart && cart.itemCount > 0 && primaryCartItem && (
          <View className="gap-4">
            <View className="flex-row items-center justify-between">
              <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
                Order Summary
              </Text>
              <TouchableOpacity
                onPress={handleClearCart}
                disabled={clearCart.isPending}
                activeOpacity={0.75}
              >
                <Text className="font-manrope-medium text-[13px] text-chovia-error">
                  {clearCart.isPending ? "Clearing..." : "Clear cart"}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.card} className="gap-4 px-3 py-4">
              <View className="flex-row items-start gap-3">
                <Image
                  source={
                    primaryCartItem.imageUrl
                      ? { uri: primaryCartItem.imageUrl }
                      : fallbackDishImg
                  }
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
                        {primaryCartItem.name}
                      </Text>
                      <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-deep">
                        {primaryCartItem.priceFormatted}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted"
                    >
                      {cart.restaurantName
                        ? `From ${cart.restaurantName}`
                        : "Ready for checkout"}
                    </Text>
                  </View>

                  <View className="h-[40px] flex-row items-center justify-center gap-2 rounded-full bg-chovia-background px-2">
                    <TouchableOpacity
                      onPress={() => {
                        if (primaryCartItem.quantity <= 1) {
                          void removeCartItem.mutate(primaryCartItem.id);
                        } else {
                          void updateCartItem.mutate({
                            itemId: primaryCartItem.id,
                            quantity: primaryCartItem.quantity - 1,
                          });
                        }
                      }}
                      className="h-8 w-8 items-center justify-center"
                    >
                      <MinusIcon size={10} color={COLORS.deep} />
                    </TouchableOpacity>
                    <Text className="min-w-[16px] text-center font-manrope-medium text-[12px] text-chovia-deep">
                      {primaryCartItem.quantity}
                    </Text>
                    <TouchableOpacity
                      onPress={() =>
                        void updateCartItem.mutate({
                          itemId: primaryCartItem.id,
                          quantity: primaryCartItem.quantity + 1,
                        })
                      }
                      className="h-8 w-8 items-center justify-center"
                    >
                      <PlusIcon size={10} color={COLORS.deep} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>

              <View className="h-[1px] w-full bg-chovia-border" />

              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-muted">
                  Total {cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}
                </Text>
                <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-deep">
                  {cart.pricing.subtotalFormatted}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => router.push("/orders/cart")}
                activeOpacity={0.9}
                className="w-full items-center justify-center rounded-full bg-chovia-green px-4 py-2.5"
              >
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-white">
                  Place Order
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Ordered Items Section */}
        <View className="gap-4">
          <View className="flex-row items-center justify-between">
            <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
              Ordered Items
            </Text>
            {(orders?.length ?? 0) > 0 && (
              <TouchableOpacity onPress={() => setShowAllOrders((prev) => !prev)}>
                <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-green">
                  {showAllOrders ? "Show Less" : "See All"}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {isLoading ? (
            <LoadingView label="Loading orders..." />
          ) : isError ? (
            <ErrorState
              message={error instanceof ApiClientError ? error.message : "Could not load orders."}
              onRetry={() => void refetch()}
            />
          ) : visibleOrders.length === 0 ? (
            <EmptyState
              title="No orders yet"
              description="When you place an order, live updates and tracking will appear here."
              actionLabel="Explore Restaurants"
              onAction={() => router.replace("/(tabs)")}
            />
          ) : (
            <View className="gap-4">
              {visibleOrders.map((order) => {
                const meta = getOrderStatusMeta(order.status);
                const firstItem = order.items[0];
                return (
                  <View key={order.id} style={styles.card} className="p-3">
                    <View className="flex-row items-start gap-3">
                      <Image
                        source={
                          firstItem?.imageUrl
                            ? { uri: firstItem.imageUrl }
                            : fallbackDishImg
                        }
                        className="h-[88px] w-[88px] rounded-[20px] bg-chovia-background"
                        resizeMode="cover"
                      />
                      <View className="flex-1 justify-between gap-2">
                        <View className="gap-1">
                          <Text
                            numberOfLines={1}
                            className="font-manrope-semibold text-[14px] leading-[20px] text-chovia-deep"
                          >
                            {firstItem
                              ? order.items.length > 1
                                ? `${firstItem.itemName} +${order.items.length - 1}`
                                : firstItem.itemName
                              : `Order #${order.orderNumber}`}
                          </Text>
                          <Text className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted">
                            Delivery
                          </Text>
                          <Text
                            numberOfLines={1}
                            className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted"
                          >
                            {order.deliveryAddressText}
                          </Text>
                          <Text
                            numberOfLines={1}
                            className="font-manrope-medium text-[12px] leading-[18px] text-chovia-muted"
                          >
                            From {order.restaurantName}
                          </Text>
                        </View>

                        <View className="flex-row items-center justify-between pt-1">
                          <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-green">
                            {meta.label}
                          </Text>
                          <TouchableOpacity
                            onPress={() => router.push(`/orders/${order.id}`)}
                            activeOpacity={0.85}
                            className="rounded-full bg-chovia-green px-4 py-1"
                          >
                            <Text className="font-manrope-medium text-[12px] leading-[20px] text-white">
                              Track
                            </Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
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
  searchBar: {
    backgroundColor: "#FFFFFF",
    borderRadius: 99,
    minHeight: 44,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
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
});
