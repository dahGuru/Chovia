import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Button } from "../../components/Button";
import { FloatingCartBar } from "../../components/FloatingCartBar";
import {
  BellIcon,
  ChevronRightIcon,
  MicIcon,
  PinIcon,
  SearchIcon,
} from "../../components/Icons";
import { RestaurantCard } from "../../components/RestaurantCard";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useAddresses,
  useCuisines,
  useNotifications,
  useRestaurants,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { CustomerLocationError, locationService } from "../../services/locationService";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";
import catAfrican from "../../assets/images/cat_african.png";
import catAsian from "../../assets/images/cat_asian.png";
import catBuka from "../../assets/images/cat_buka.png";
import catLocal from "../../assets/images/cat_local.png";

const FALLBACK_CUISINE_IMAGES = [catAfrican, catAsian, catLocal, catBuka];

export default function CustomerHomeScreen() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);
  const liveLocation = useLocationStore((s) => s.liveLocation);
  const permissionStatus = useLocationStore((s) => s.permissionStatus);
  const setLiveLocation = useLocationStore((s) => s.setLiveLocation);
  const setPermissionStatus = useLocationStore((s) => s.setPermissionStatus);
  const hydratePromptFlag = useLocationStore((s) => s.hydratePromptFlag);
  const markPromptCompleted = useLocationStore((s) => s.markPromptCompleted);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeCuisineId, setActiveCuisineId] = useState<string>("all");
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);

  const { data: addresses } = useAddresses();
  const {
    data: cuisinesData,
    isLoading: loadingCuisines,
    isError: isCuisinesError,
    refetch: refetchCuisines,
  } = useCuisines();
  const { data: notifications } = useNotifications();

  const detectAndSetLiveLocation = useCallback(
    async (requestPermissionIfNeeded: boolean) => {
      setLocating(true);
      setLocationNotice(null);
      try {
        const coords = await locationService.getCurrentCoordinates(requestPermissionIfNeeded);
        setPermissionStatus("granted");
        const geocoded = await locationService.reverseGeocode(
          coords.latitude,
          coords.longitude
        );
        setLiveLocation({
          addressText: geocoded.formattedAddress,
          latitude: geocoded.latitude,
          longitude: geocoded.longitude,
          placeId: geocoded.placeId ?? null,
        });
        setShowPermissionModal(false);
        await markPromptCompleted();
      } catch (err) {
        if (err instanceof CustomerLocationError) {
          if (err.code === "PERMISSION_BLOCKED") {
            setPermissionStatus("blocked");
            setLocationNotice(err.message);
          } else if (err.code === "PERMISSION_DENIED") {
            setPermissionStatus("denied");
            setLocationNotice(err.message);
          } else {
            setLocationNotice(err.message);
          }
        } else if (err instanceof ApiClientError) {
          setLocationNotice(err.message);
        } else {
          setLocationNotice("Could not resolve your current location.");
        }
      } finally {
        setLocating(false);
      }
    },
    [markPromptCompleted, setLiveLocation, setPermissionStatus]
  );

  useEffect(() => {
    let cancelled = false;
    const initLocation = async () => {
      const alreadyPrompted = await hydratePromptFlag();
      const perm = await locationService.getForegroundPermissionStatus();
      if (cancelled) return;

      if (perm.status === "granted") {
        setPermissionStatus("granted");
        if (!liveLocation) {
          void detectAndSetLiveLocation(false);
        }
        return;
      }

      if (perm.status === "denied" && !perm.canAskAgain) {
        setPermissionStatus("blocked");
        if (!alreadyPrompted) {
          setShowPermissionModal(true);
        }
        return;
      }

      if (!alreadyPrompted) {
        setShowPermissionModal(true);
      }
    };

    void initLocation();
    return () => {
      cancelled = true;
    };
  }, [detectAndSetLiveLocation, hydratePromptFlag, liveLocation, setPermissionStatus]);

  const activeSavedAddress = useMemo(() => {
    if (!addresses || addresses.length === 0) return null;
    if (selectedAddressId) {
      const match = addresses.find((a) => a.id === selectedAddressId);
      if (match) return match;
    }
    return liveLocation ? null : (addresses.find((a) => a.isDefault) ?? addresses[0] ?? null);
  }, [addresses, selectedAddressId, liveLocation]);

  const activeCoords = useMemo(() => {
    if (activeSavedAddress) {
      return {
        latitude: activeSavedAddress.latitude,
        longitude: activeSavedAddress.longitude,
      };
    }
    if (liveLocation) {
      return {
        latitude: liveLocation.latitude,
        longitude: liveLocation.longitude,
      };
    }
    return undefined;
  }, [activeSavedAddress, liveLocation]);

  const effectiveSearch = useMemo(() => {
    const trimmed = searchQuery.trim();
    return trimmed || undefined;
  }, [searchQuery]);

  const effectiveCuisineId = useMemo(() => {
    if (searchQuery.trim() || activeCuisineId === "all") return undefined;
    return activeCuisineId;
  }, [searchQuery, activeCuisineId]);

  const {
    data: restaurantsData,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useRestaurants({
    search: effectiveSearch,
    cuisineId: effectiveCuisineId,
    latitude: activeCoords?.latitude,
    longitude: activeCoords?.longitude,
    radiusKm: 25,
    limit: 20,
  });

  const activeCuisines = useMemo(
    () => (cuisinesData ?? []).filter((c) => c.isActive),
    [cuisinesData]
  );

  const activeCuisineName = useMemo(() => {
    if (activeCuisineId === "all") return undefined;
    return activeCuisines.find((c) => c.id === activeCuisineId)?.name;
  }, [activeCuisineId, activeCuisines]);

  const unreadCount = useMemo(
    () => (notifications ? notifications.filter((n) => !n.isRead).length : 0),
    [notifications]
  );

  const restaurants = restaurantsData?.items ?? [];

  const deliveringToLabel = activeSavedAddress
    ? activeSavedAddress.addressText
    : liveLocation
      ? liveLocation.addressText
      : isAuthenticated
        ? "Select delivery address"
        : "Detect delivery location";

  const handleDeliveringToPress = () => {
    if (isAuthenticated) {
      router.push("/profile/addresses");
    } else {
      setShowPermissionModal(true);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View className="flex-1 bg-chovia-background">
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-5 pb-6 pt-2"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                void refetch();
                void refetchCuisines();
              }}
              tintColor={COLORS.primary}
            />
          }
        >
          {/* Top Delivery Address & Notification Bar */}
          <View className="flex-row items-center justify-between">
            <TouchableOpacity
              onPress={handleDeliveringToPress}
              activeOpacity={0.75}
              className="flex-1 flex-row items-center gap-2.5 pr-3"
            >
              <View style={styles.circleBtn}>
                {locating ? (
                  <ActivityIndicator size="small" color={COLORS.primary} />
                ) : (
                  <PinIcon size={20} color={COLORS.deep} />
                )}
              </View>
              <View className="flex-1">
                <Text className="font-manrope-medium text-[14px] leading-[20px] text-chovia-muted">
                  Deliver now
                </Text>
                <View className="flex-row items-center gap-1">
                  <Text
                    numberOfLines={1}
                    className="flex-shrink font-manrope-semibold text-[16px] leading-[20px] text-chovia-deep"
                  >
                    {deliveringToLabel}
                  </Text>
                  <View style={{ transform: [{ rotate: "90deg" }] }}>
                    <ChevronRightIcon size={16} color={COLORS.deep} />
                  </View>
                </View>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                router.push(isAuthenticated ? "/profile/notifications" : "/(auth)/login")
              }
              activeOpacity={0.75}
              style={styles.circleBtn}
              accessibilityLabel="Notifications"
            >
              <BellIcon size={20} color={COLORS.deep} />
              {unreadCount > 0 && (
                <View className="absolute right-2.5 top-2 h-2 w-2 rounded-full bg-chovia-green" />
              )}
            </TouchableOpacity>
          </View>

          {permissionStatus === "blocked" && !activeSavedAddress && !liveLocation && (
            <View className="mt-3 flex-row items-center justify-between rounded-[14px] border border-amber-200 bg-amber-50 px-3.5 py-2.5">
              <Text className="flex-1 pr-2 font-manrope text-[12px] text-amber-900">
                Location access is blocked. Enable it in Settings or choose a saved address.
              </Text>
              <TouchableOpacity onPress={() => void locationService.openDeviceSettings()}>
                <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                  Open Settings
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Pill Search Bar */}
          <View style={styles.searchBar} className="mt-6 flex-row items-center gap-2.5 px-3.5 py-2.5">
            <SearchIcon size={20} color={COLORS.deep} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search restaurants, meals and more"
              placeholderTextColor={COLORS.muted}
              returnKeyType="search"
              className="flex-1 font-manrope-medium text-[14px] text-chovia-deep"
            />
            {searchQuery.length > 0 ? (
              <TouchableOpacity onPress={() => setSearchQuery("")}>
                <Text className="font-manrope-medium text-[12px] text-chovia-green">Clear</Text>
              </TouchableOpacity>
            ) : (
              <MicIcon size={20} color={COLORS.deep} />
            )}
          </View>

          {/* Category Cards */}
          <View className="mt-6">
            {isCuisinesError ? (
              <View className="flex-row items-center justify-between rounded-[16px] bg-chovia-card px-4 py-3">
                <Text className="font-manrope text-[12px] text-chovia-muted">
                  Could not load cuisines.
                </Text>
                <TouchableOpacity onPress={() => void refetchCuisines()}>
                  <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                    Retry
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-3 pr-1 py-1"
              >
                {loadingCuisines && activeCuisines.length === 0 ? (
                  <View className="justify-center px-3 py-4">
                    <Text className="font-manrope text-[12px] text-chovia-subtle">
                      Loading categories...
                    </Text>
                  </View>
                ) : (
                  activeCuisines.map((cuisine, index) => {
                    const isSelected = activeCuisineId === cuisine.id && !searchQuery.trim();
                    const fallbackImg =
                      FALLBACK_CUISINE_IMAGES[index % FALLBACK_CUISINE_IMAGES.length] ?? catLocal;
                    return (
                      <TouchableOpacity
                        key={cuisine.id}
                        onPress={() => {
                          setSearchQuery("");
                          setActiveCuisineId((prev) =>
                            prev === cuisine.id ? "all" : cuisine.id
                          );
                        }}
                        activeOpacity={0.85}
                        style={[
                          styles.categoryCard,
                          isSelected && styles.categoryCardSelected,
                        ]}
                      >
                        <Image
                          source={cuisine.imageUrl ? { uri: cuisine.imageUrl } : fallbackImg}
                          className="h-7 w-7 rounded-[8px]"
                          resizeMode="contain"
                        />
                        <Text
                          numberOfLines={1}
                          className={`mt-1 font-manrope-medium text-[12px] leading-[16px] ${
                            isSelected ? "text-chovia-green" : "text-chovia-deep"
                          }`}
                        >
                          {cuisine.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            )}
          </View>

          {/* Explore Restaurants Header */}
          <View className="mt-6 flex-row items-end justify-between">
            <Text className="font-manrope-semibold text-[16px] leading-[24px] text-chovia-deep">
              Explore Restaurants
            </Text>
            <TouchableOpacity
              onPress={() => {
                if (activeCuisineId !== "all" || searchQuery.trim()) {
                  setSearchQuery("");
                  setActiveCuisineId("all");
                } else {
                  router.push("/(tabs)/menu");
                }
              }}
            >
              <Text className="font-manrope-semibold text-[16px] leading-[20px] text-chovia-green">
                See All
              </Text>
            </TouchableOpacity>
          </View>

          {/* Restaurants Grid */}
          <View className="mt-4">
            {isLoading ? (
              <LoadingView label="Finding nearby restaurants..." />
            ) : isError ? (
              <ErrorState
                message={
                  error instanceof ApiClientError
                    ? error.message
                    : "Unable to load restaurants right now."
                }
                onRetry={() => void refetch()}
              />
            ) : restaurants.length === 0 ? (
              <EmptyState
                title="No restaurants found"
                description={
                  effectiveSearch
                    ? `No active kitchens matched "${effectiveSearch}".`
                    : activeCuisineName
                      ? `No active kitchens matched "${activeCuisineName}".`
                      : "No active restaurants are currently available in this area."
                }
                actionLabel={effectiveSearch || effectiveCuisineId ? "Reset filters" : undefined}
                onAction={
                  effectiveSearch || effectiveCuisineId
                    ? () => {
                        setSearchQuery("");
                        setActiveCuisineId("all");
                      }
                    : undefined
                }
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

      {/* First-Launch Location Permission Modal */}
      <Modal
        visible={showPermissionModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          void markPromptCompleted();
          setShowPermissionModal(false);
        }}
      >
        <View className="flex-1 justify-end bg-black/50 p-5">
          <View className="gap-3.5 rounded-[24px] bg-chovia-card p-6">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
              <PinIcon size={24} color={COLORS.primary} />
            </View>
            <Text className="font-manrope-bold text-[20px] text-chovia-deep">
              Delivering to your area
            </Text>
            <Text className="font-manrope text-[14px] leading-[20px] text-chovia-muted">
              CHOVIA uses your current Nigerian location to show nearby open kitchens and estimate
              accurate delivery fees. Your live location is never saved as a permanent address
              unless you choose to save it.
            </Text>

            {locationNotice && (
              <View className="rounded-[12px] border border-amber-200 bg-amber-50 p-3">
                <Text className="font-manrope text-[12px] text-amber-900">{locationNotice}</Text>
              </View>
            )}

            {permissionStatus === "blocked" ? (
              <Button
                label="Open Device Settings"
                onPress={() => void locationService.openDeviceSettings()}
              />
            ) : (
              <Button
                label="Use Current Location"
                loading={locating}
                onPress={() => void detectAndSetLiveLocation(true)}
              />
            )}

            <Button
              label="Search for an Address or Place"
              variant="secondary"
              onPress={() => {
                setShowPermissionModal(false);
                router.push("/profile/address-details?mode=first-launch");
              }}
            />

            {isAuthenticated && (
              <Button
                label="Choose Saved Address"
                variant="secondary"
                onPress={() => {
                  void markPromptCompleted();
                  setShowPermissionModal(false);
                  router.push("/profile/addresses");
                }}
              />
            )}

            <Button
              label="Not Now"
              variant="text"
              onPress={() => {
                void markPromptCompleted();
                setShowPermissionModal(false);
              }}
            />
          </View>
        </View>
      </Modal>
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
    minHeight: 46,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  categoryCard: {
    width: 76,
    height: 64,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  categoryCardSelected: {
    borderWidth: 1.5,
    borderColor: "#235347",
    backgroundColor: "#EEF5F2",
  },
});
