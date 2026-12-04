import React, { useMemo, useState } from "react";
import { Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { ScreenHeader } from "../../components/AccountHeader";
import { DishCard } from "../../components/DishCard";
import { BackIcon, ClockIcon, HeartIcon, StarIcon } from "../../components/Icons";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useAddToCart,
  useCart,
  useFavorites,
  useRemoveCartItem,
  useRestaurant,
  useRestaurantMenu,
  useRestaurantReviews,
  useToggleFavorite,
  useUpdateCartItem,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import type { MenuItemResponseDto } from "../../services/restaurantService";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";
import logoFallbackImg from "../../assets/images/res_victorious.png";

export default function RestaurantDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const restaurantId = typeof id === "string" ? id : "";

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [logoError, setLogoError] = useState(false);

  const {
    data: restaurant,
    isLoading: loadingRestaurant,
    isError: isRestaurantError,
    error: restaurantError,
    refetch: refetchRestaurant,
  } = useRestaurant(restaurantId);

  React.useEffect(() => {
    setLogoError(false);
  }, [restaurant?.logoUrl]);

  const {
    data: categories,
    isLoading: loadingMenu,
    isError: isMenuError,
    error: menuError,
    refetch: refetchMenu,
  } = useRestaurantMenu(restaurantId);

  const { data: cart } = useCart(selectedAddressId);
  const { data: favorites } = useFavorites();
  const { data: reviewsData } = useRestaurantReviews(restaurantId, 1, 5);

  const addToCart = useAddToCart();
  const updateCartItem = useUpdateCartItem();
  const removeCartItem = useRemoveCartItem();
  const toggleFavorite = useToggleFavorite();

  const cartItemByMenuId = useMemo(() => {
    const map = new Map<string, { cartItemId: string; quantity: number }>();
    for (const item of cart?.items ?? []) {
      map.set(item.menuItemId, { cartItemId: item.id, quantity: item.quantity });
    }
    return map;
  }, [cart]);

  const favoriteIds = useMemo(
    () => new Set((favorites ?? []).map((f) => f.menuItemId)),
    [favorites]
  );

  const visibleCategories = useMemo(() => {
    if (!categories) return [];
    if (selectedCategoryId === "all") return categories;
    return categories.filter((c) => c.id === selectedCategoryId);
  }, [categories, selectedCategoryId]);

  const handleAddDish = async (item: MenuItemResponseDto) => {
    if (!isAuthenticated) {
      router.push("/(auth)/login");
      return;
    }

    const existing = cartItemByMenuId.get(item.id);
    if (existing && !existing.cartItemId.startsWith("optimistic-")) {
      await updateCartItem
        .mutateAsync({ itemId: existing.cartItemId, quantity: existing.quantity + 1 })
        .catch((err) => {
          Alert.alert(
            "Unable to update cart",
            err instanceof ApiClientError ? err.message : "Please try again."
          );
        });
      return;
    }

    if (existing?.cartItemId.startsWith("optimistic-")) {
      await addToCart
        .mutateAsync({
          menuItemId: item.id,
          quantity: 1,
          clearCartIfDifferentRestaurant: false,
          optimistic: {
            name: item.name,
            priceMinor: item.priceMinor,
            imageUrl: item.imageUrl ?? null,
            restaurantId,
            restaurantName: restaurant?.name ?? "",
          },
        })
        .catch((err) => {
          Alert.alert(
            "Unable to update cart",
            err instanceof ApiClientError ? err.message : "Please try again."
          );
        });
      return;
    }

    if (
      cart?.restaurantId &&
      cart.itemCount > 0 &&
      cart.restaurantId !== restaurantId
    ) {
      Alert.alert(
        "Replace current cart?",
        `Your cart contains items from ${cart.restaurantName ?? "another restaurant"}. Clear your cart and add ${item.name}?`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Replace Cart",
            style: "destructive",
            onPress: () => {
              void addToCart
                .mutateAsync({
                  menuItemId: item.id,
                  quantity: 1,
                  clearCartIfDifferentRestaurant: true,
                  optimistic: {
                    name: item.name,
                    priceMinor: item.priceMinor,
                    imageUrl: item.imageUrl ?? null,
                    restaurantId,
                    restaurantName: restaurant?.name ?? "",
                  },
                })
                .catch((err) => {
                  Alert.alert(
                    "Unable to add item",
                    err instanceof ApiClientError ? err.message : "Please try again."
                  );
                });
            },
          },
        ]
      );
      return;
    }

    await addToCart
      .mutateAsync({
        menuItemId: item.id,
        quantity: 1,
        clearCartIfDifferentRestaurant: false,
        optimistic: {
          name: item.name,
          priceMinor: item.priceMinor,
          imageUrl: item.imageUrl ?? null,
          restaurantId,
          restaurantName: restaurant?.name ?? "",
        },
      })
      .catch((err) => {
        Alert.alert(
          "Unable to add item",
          err instanceof ApiClientError ? err.message : "Please try again."
        );
      });
  };

  const handleDecrementDish = async (item: MenuItemResponseDto) => {
    const existing = cartItemByMenuId.get(item.id);
    if (!existing || existing.cartItemId.startsWith("optimistic-")) return;

    if (existing.quantity <= 1) {
      await removeCartItem.mutateAsync(existing.cartItemId).catch(() => undefined);
    } else {
      await updateCartItem
        .mutateAsync({ itemId: existing.cartItemId, quantity: existing.quantity - 1 })
        .catch(() => undefined);
    }
  };

  if (loadingRestaurant || loadingMenu) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Restaurant" />
        <LoadingView label="Loading restaurant menu..." />
      </SafeAreaView>
    );
  }

  if (isRestaurantError || !restaurant) {
    return (
      <SafeAreaView className="flex-1 bg-chovia-background">
        <ScreenHeader title="Restaurant" />
        <View className="px-5 pt-6">
          <ErrorState
            message={
              restaurantError instanceof ApiClientError
                ? restaurantError.message
                : "Could not load restaurant details."
            }
            onRetry={() => void refetchRestaurant()}
          />
        </View>
      </SafeAreaView>
    );
  }

  const cuisines =
    restaurant.cuisines && restaurant.cuisines.length > 0
      ? restaurant.cuisines
      : ["Local Kitchen"];

  const etaLabel =
    typeof restaurant.distanceKm === "number"
      ? `${Math.max(15, Math.round(15 + restaurant.distanceKm * 4))} mins`
      : "25 mins";

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <View className="flex-1 bg-chovia-background">
        <ScrollView className="flex-1" contentContainerClassName="pb-6">
          {/* Logo-only Hero Stage + Floating Header Buttons */}
          <View className="relative items-center px-5 pt-2">
            <View className="z-10 w-full flex-row items-center justify-between">
              <TouchableOpacity
                onPress={() => router.back()}
                activeOpacity={0.75}
                style={styles.circleBtn}
                accessibilityLabel="Go back"
              >
                <BackIcon size={20} color={COLORS.deep} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push("/profile/favorites")}
                activeOpacity={0.75}
                style={styles.circleBtn}
                accessibilityLabel="Favorites"
              >
                <HeartIcon size={20} color={COLORS.deep} />
              </TouchableOpacity>
            </View>

            <View className="-mt-6 h-[196px] w-[240px] items-center justify-center">
              <Image
                source={
                  restaurant.logoUrl && !logoError
                    ? { uri: restaurant.logoUrl }
                    : logoFallbackImg
                }
                onError={() => setLogoError(true)}
                className="h-full w-full"
                resizeMode="contain"
              />
            </View>
          </View>

          {/* Overlapping Restaurant Info Card */}
          <View className="-mt-4 px-5">
            <View style={styles.infoCard} className="gap-3 p-4">
              <View className="gap-1.5">
                <View className="flex-row items-end justify-between gap-2">
                  <Text className="flex-1 font-manrope-semibold text-[20px] leading-[24px] text-chovia-deep">
                    {restaurant.name}
                  </Text>
                  <Text className="font-manrope-medium text-[12px] leading-[20px] text-chovia-deep">
                    ₦₦
                  </Text>
                </View>

                <View className="flex-row flex-wrap items-center gap-2">
                  <View className="flex-row items-center gap-1">
                    <StarIcon size={15} color={COLORS.gold} />
                    <Text className="font-manrope-medium text-[14px] text-chovia-deep">
                      {(restaurant.ratingCount ?? 0) > 0
                        ? (restaurant.averageRating ?? 0).toFixed(1)
                        : "New"}
                    </Text>
                    <Text className="font-manrope-medium text-[14px] text-chovia-muted">
                      ({restaurant.ratingCount ?? 0}{" "}
                      {(restaurant.ratingCount ?? 0) === 1 ? "review" : "reviews"})
                    </Text>
                  </View>
                  <View className="h-[2px] w-[2px] rounded-full bg-chovia-muted" />
                  <View className="flex-row items-center gap-1">
                    <ClockIcon size={15} color={COLORS.primary} />
                    <Text className="font-manrope-medium text-[14px] text-chovia-deep">
                      {etaLabel}
                    </Text>
                  </View>
                  {restaurant.availability !== "OPEN" && (
                    <View className="rounded-full bg-slate-700 px-2 py-0.5">
                      <Text className="font-manrope-medium text-[10px] text-white">Closed</Text>
                    </View>
                  )}
                </View>

                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  {restaurant.description || "Fresh local favourites, made for you"}
                </Text>
              </View>

              {/* Cuisines Pill Tags */}
              <View className="flex-row flex-wrap items-center gap-2">
                {cuisines.map((cuisine) => (
                  <View
                    key={cuisine}
                    className="rounded-full bg-chovia-background px-2.5 py-1"
                  >
                    <Text className="font-manrope-medium text-[12px] leading-[16px] text-chovia-muted">
                      {cuisine}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Menu Category Filter Pills */}
          {categories && categories.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="px-5 pt-5 pb-1 gap-2"
            >
              <TouchableOpacity
                onPress={() => setSelectedCategoryId("all")}
                style={[
                  styles.categoryPill,
                  selectedCategoryId === "all" && styles.categoryPillActive,
                ]}
              >
                <Text
                  className={`font-manrope-medium text-[12px] leading-[16px] ${
                    selectedCategoryId === "all" ? "text-white" : "text-chovia-deep"
                  }`}
                >
                  All
                </Text>
              </TouchableOpacity>

              {categories.map((cat) => (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => setSelectedCategoryId(cat.id)}
                  style={[
                    styles.categoryPill,
                    selectedCategoryId === cat.id && styles.categoryPillActive,
                  ]}
                >
                  <Text
                    className={`font-manrope-medium text-[12px] leading-[16px] ${
                      selectedCategoryId === cat.id ? "text-white" : "text-chovia-muted"
                    }`}
                  >
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Menu Items */}
          <View className="mt-4 px-5">
            {isMenuError ? (
              <ErrorState
                message={
                  menuError instanceof ApiClientError
                    ? menuError.message
                    : "Unable to load menu."
                }
                onRetry={() => void refetchMenu()}
              />
            ) : visibleCategories.length === 0 ? (
              <EmptyState
                title="No menu items yet"
                description="This restaurant hasn't published dishes in this category yet."
              />
            ) : (
              visibleCategories.map((category) => (
                <View key={category.id} className="mb-5">
                  {selectedCategoryId === "all" && (
                    <Text className="mb-3 font-manrope-semibold text-[16px] text-chovia-deep">
                      {category.name}
                    </Text>
                  )}
                  {category.items.length === 0 ? (
                    <Text className="font-manrope text-[13px] text-chovia-muted">
                      No dishes available in {category.name}.
                    </Text>
                  ) : (
                    <View className="flex-row flex-wrap justify-between gap-y-4">
                      {category.items.map((item) => {
                        const cartEntry = cartItemByMenuId.get(item.id);
                        return (
                          <DishCard
                            key={item.id}
                            item={item}
                            quantityInCart={cartEntry?.quantity ?? 0}
                            isFavorite={favoriteIds.has(item.id)}
                            disabled={item.availability !== "AVAILABLE"}
                            onAdd={() => void handleAddDish(item)}
                            onDecrement={() => void handleDecrementDish(item)}
                            onToggleFavorite={
                              isAuthenticated
                                ? () => void toggleFavorite.mutate(item.id)
                                : undefined
                            }
                          />
                        );
                      })}
                    </View>
                  )}
                </View>
              ))
            )}

            {/* Recent Customer Reviews */}
            <View className="mt-2 gap-3 rounded-[16px] bg-white p-4">
              <View className="flex-row items-center justify-between">
                <Text className="font-manrope-semibold text-[16px] text-chovia-deep">
                  Customer Reviews
                </Text>
                <View className="flex-row items-center gap-1">
                  <StarIcon size={14} color={COLORS.gold} />
                  <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                    {(reviewsData?.summary.ratingCount ?? restaurant.ratingCount ?? 0) > 0
                      ? (
                          reviewsData?.summary.averageRating ??
                          restaurant.averageRating ??
                          0
                        ).toFixed(1)
                      : "New"}
                  </Text>
                  <Text className="font-manrope text-[12px] text-chovia-muted">
                    ({reviewsData?.summary.ratingCount ?? restaurant.ratingCount ?? 0})
                  </Text>
                </View>
              </View>

              {!reviewsData || reviewsData.items.length === 0 ? (
                <Text className="font-manrope text-[13px] text-chovia-muted">
                  No reviews yet. Be the first to rate after delivery!
                </Text>
              ) : (
                reviewsData.items.map((rev) => (
                  <View
                    key={rev.id}
                    className="gap-1 border-t border-chovia-border pt-2.5"
                  >
                    <View className="flex-row items-center justify-between">
                      <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                        {rev.customerDisplayName}
                      </Text>
                      <View className="flex-row items-center gap-0.5">
                        <StarIcon size={12} color={COLORS.gold} />
                        <Text className="font-manrope-semibold text-[12px] text-chovia-deep">
                          {rev.rating}.0
                        </Text>
                      </View>
                    </View>
                    {rev.comment && (
                      <Text className="font-manrope text-[13px] leading-[18px] text-chovia-muted">
                        {rev.comment}
                      </Text>
                    )}
                  </View>
                ))
              )}
            </View>
          </View>
        </ScrollView>

        {/* Bottom Cart Bar matching Figma 1:567 */}
        {cart && cart.itemCount > 0 && (
          <View style={styles.bottomBar}>
            <View>
              <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep">
                {cart.pricing.subtotalFormatted}
              </Text>
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                Total {cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push("/orders/cart")}
              activeOpacity={0.9}
              className="min-w-[162px] items-center justify-center rounded-full bg-chovia-green px-5 py-2.5"
            >
              <Text className="font-manrope-medium text-[14px] leading-[20px] text-white">
                Go to orders
              </Text>
            </TouchableOpacity>
          </View>
        )}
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
  infoCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  categoryPill: {
    backgroundColor: "#FFFFFF",
    borderRadius: 99,
    paddingHorizontal: 16,
    paddingVertical: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  categoryPillActive: {
    backgroundColor: "#235347",
  },
  bottomBar: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 8,
  },
});
