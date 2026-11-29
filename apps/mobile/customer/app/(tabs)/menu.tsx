import React, { useMemo, useState } from "react";
import {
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
import { FloatingCartBar } from "../../components/FloatingCartBar";
import { CloseIcon, SearchIcon } from "../../components/Icons";
import { RestaurantCard } from "../../components/RestaurantCard";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import { useCuisines, useRestaurants } from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { COLORS } from "../../utils/theme";
import promoJollofBanner from "../../assets/images/promo_jollof_banner.png";

export default function CustomerMenuBrowseScreen() {
  const [showSearch, setShowSearch] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedCuisineId, setSelectedCuisineId] = useState<string>("all");
  const [onlyOpen, setOnlyOpen] = useState(false);

  const { data: cuisinesData } = useCuisines();
  const activeCuisines = useMemo(
    () => (cuisinesData ?? []).filter((c) => c.isActive),
    [cuisinesData]
  );

  const { data, isLoading, isError, error, refetch, isRefetching } = useRestaurants({
    search: search.trim() || undefined,
    cuisineId: selectedCuisineId !== "all" ? selectedCuisineId : undefined,
    limit: 50,
  });

  const restaurants = useMemo(() => {
    const list = data?.items ?? [];
    return onlyOpen ? list.filter((r) => r.availability === "OPEN") : list;
  }, [data, onlyOpen]);

  const handleToggleSearch = () => {
    if (showSearch) {
      setSearch("");
      setShowSearch(false);
    } else {
      setShowSearch(true);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <View className="flex-1 bg-chovia-background">
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pb-6 pt-2"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={COLORS.primary}
            />
          }
        >
          {/* Top Bar: Browse Kitchens + Search Icon Toggle */}
          <View className="flex-row items-center justify-between">
            <Text className="font-manrope-semibold text-[18px] leading-[24px] text-chovia-deep">
              Browse Kitchens
            </Text>
            <TouchableOpacity
              onPress={handleToggleSearch}
              activeOpacity={0.75}
              style={styles.circleBtn}
              accessibilityLabel={showSearch ? "Close search" : "Open search"}
            >
              {showSearch ? (
                <CloseIcon size={18} color={COLORS.deep} />
              ) : (
                <SearchIcon size={20} color={COLORS.deep} />
              )}
            </TouchableOpacity>
          </View>

          {/* Search Bar (hidden by default; shown only when search icon is tapped) */}
          {showSearch && (
            <View style={styles.searchBar} className="mt-4 flex-row items-center gap-2.5 px-3.5 py-2.5">
              <SearchIcon size={18} color={COLORS.subtle} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search kitchens by name or cuisine..."
                placeholderTextColor={COLORS.subtle}
                autoFocus
                returnKeyType="search"
                className="flex-1 font-manrope text-[14px] text-chovia-deep"
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch("")}>
                  <Text className="font-manrope-medium text-[12px] text-chovia-green">Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Category Filter Pills */}
          <View className="mt-5 flex-row flex-wrap items-center gap-2">
            <TouchableOpacity
              onPress={() => {
                setSelectedCuisineId("all");
                setOnlyOpen(false);
              }}
              activeOpacity={0.85}
              style={[
                styles.pill,
                selectedCuisineId === "all" && !onlyOpen && styles.pillActive,
              ]}
            >
              <Text
                className={`font-manrope-medium text-[12px] leading-[16px] ${
                  selectedCuisineId === "all" && !onlyOpen
                    ? "text-white"
                    : "text-chovia-muted"
                }`}
              >
                All
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setOnlyOpen((prev) => !prev)}
              activeOpacity={0.85}
              style={[styles.pill, onlyOpen && styles.pillActive]}
            >
              <Text
                className={`font-manrope-medium text-[12px] leading-[16px] ${
                  onlyOpen ? "text-white" : "text-chovia-muted"
                }`}
              >
                Open Now
              </Text>
            </TouchableOpacity>

            {activeCuisines.map((cuisine) => {
              const active = selectedCuisineId === cuisine.id;
              return (
                <TouchableOpacity
                  key={cuisine.id}
                  onPress={() =>
                    setSelectedCuisineId((prev) => (prev === cuisine.id ? "all" : cuisine.id))
                  }
                  activeOpacity={0.85}
                  style={[styles.pill, active && styles.pillActive]}
                >
                  <Text
                    className={`font-manrope-medium text-[12px] leading-[16px] ${
                      active ? "text-white" : "text-chovia-muted"
                    }`}
                  >
                    {cuisine.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Promotional Banner */}
          <View className="mt-6 flex-row items-center justify-between gap-3 rounded-[16px] bg-chovia-green px-5 py-3">
            <View className="flex-1 gap-1.5">
              <View>
                <Text className="font-manrope-bold text-[20px] leading-[28px] text-white">
                  Get 10% off
                </Text>
                <Text className="font-manrope-bold text-[20px] leading-[26px] text-white">
                  Your First Order
                </Text>
              </View>
              <Text className="font-manrope-medium text-[13px] leading-[18px] text-white/90">
                Delicious meals, fresh and fast. Sign up now and enjoy!
              </Text>
            </View>
            <Image
              source={promoJollofBanner}
              className="h-[106px] w-[96px]"
              resizeMode="contain"
            />
          </View>

          {/* Section Header */}
          <View className="mt-5 flex-row items-end justify-between">
            <Text className="font-manrope-semibold text-[16px] leading-[24px] text-chovia-deep">
              Explore Kitchens
            </Text>
            <TouchableOpacity
              onPress={() => {
                setSearch("");
                setSelectedCuisineId("all");
                setOnlyOpen(false);
              }}
            >
              <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-green">
                See All
              </Text>
            </TouchableOpacity>
          </View>

          {/* Kitchens 2-Column Grid */}
          <View className="mt-4">
            {isLoading ? (
              <LoadingView label="Loading kitchens..." />
            ) : isError ? (
              <ErrorState
                message={
                  error instanceof ApiClientError ? error.message : "Could not fetch kitchens."
                }
                onRetry={() => void refetch()}
              />
            ) : restaurants.length === 0 ? (
              <EmptyState
                title="No matching kitchens"
                description="Try clearing your search or turning off filters."
              />
            ) : (
              <View className="flex-row flex-wrap justify-between gap-y-3.5">
                {restaurants.map((restaurant) => (
                  <RestaurantCard
                    key={restaurant.id}
                    restaurant={restaurant}
                    compact
                    onPress={() => router.push(`/restaurant/${restaurant.id}`)}
                  />
                ))}
              </View>
            )}
          </View>
        </ScrollView>

        <FloatingCartBar />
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
  pill: {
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
  pillActive: {
    backgroundColor: "#235347",
  },
});
