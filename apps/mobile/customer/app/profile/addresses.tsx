import React, { useState } from "react";
import { Alert, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ScreenHeader } from "../../components/AccountHeader";
import { Button } from "../../components/Button";
import { PinIcon } from "../../components/Icons";
import { EmptyState, ErrorState, LoadingView } from "../../components/StateViews";
import {
  useAddresses,
  useDeleteAddress,
  useSetDefaultAddress,
} from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import { CustomerLocationError, locationService } from "../../services/locationService";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";

export default function CustomerAddressesScreen() {
  const selectedAddressId = useLocationStore((s) => s.selectedAddressId);
  const liveLocation = useLocationStore((s) => s.liveLocation);
  const setSelectedAddressId = useLocationStore((s) => s.setSelectedAddressId);
  const setLiveLocation = useLocationStore((s) => s.setLiveLocation);

  const { data: addresses, isLoading, isError, error, refetch } = useAddresses();
  const setDefaultAddress = useSetDefaultAddress();
  const deleteAddress = useDeleteAddress();
  const [locating, setLocating] = useState(false);

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    try {
      const coords = await locationService.getCurrentCoordinates(true);
      const geocoded = await locationService.reverseGeocode(coords.latitude, coords.longitude);
      setLiveLocation({
        addressText: geocoded.formattedAddress,
        latitude: geocoded.latitude,
        longitude: geocoded.longitude,
        placeId: geocoded.placeId ?? null,
      });
      setSelectedAddressId(null);
      router.back();
    } catch (err) {
      if (err instanceof CustomerLocationError && err.code === "PERMISSION_BLOCKED") {
        Alert.alert("Location Permission Blocked", err.message, [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => void locationService.openDeviceSettings() },
        ]);
      } else {
        Alert.alert(
          "Could not get location",
          err instanceof Error ? err.message : "Unable to resolve current location."
        );
      }
    } finally {
      setLocating(false);
    }
  };

  const handleDelete = (id: string, label: string) => {
    Alert.alert("Remove address?", `Delete "${label}" from your saved addresses?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          void deleteAddress.mutate(id);
          if (selectedAddressId === id) {
            setSelectedAddressId(null);
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      <ScreenHeader title="Delivery Addresses" />

      <ScrollView className="flex-1 px-5" contentContainerClassName="pb-6 pt-3 gap-3">
        {/* Temporary Live GPS Location Option */}
        <TouchableOpacity
          onPress={() => void handleUseCurrentLocation()}
          disabled={locating}
          activeOpacity={0.85}
          className={`flex-row items-center gap-3 rounded-[16px] border p-4 ${
            !selectedAddressId && liveLocation
              ? "border-chovia-green bg-emerald-50/60"
              : "border-chovia-border bg-chovia-card"
          }`}
        >
          <View className="h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
            <PinIcon size={18} color={COLORS.primary} />
          </View>
          <View className="flex-1">
            <Text className="font-manrope-semibold text-[14px] text-chovia-deep">
              {locating ? "Detecting current location..." : "Use Current GPS Location"}
            </Text>
            <Text numberOfLines={1} className="font-manrope text-[12px] text-chovia-muted">
              {liveLocation
                ? liveLocation.addressText
                : "Temporary discovery location (not saved unless you add it)"}
            </Text>
          </View>
        </TouchableOpacity>

        {isLoading ? (
          <LoadingView label="Loading saved addresses..." />
        ) : isError ? (
          <ErrorState
            message={
              error instanceof ApiClientError ? error.message : "Could not load addresses."
            }
            onRetry={() => void refetch()}
          />
        ) : !addresses || addresses.length === 0 ? (
          <EmptyState
            title="No saved addresses"
            description="Save a Nigerian delivery address so you can check out smoothly."
          />
        ) : (
          addresses.map((addr) => {
            const isActive = selectedAddressId
              ? selectedAddressId === addr.id
              : !liveLocation && addr.isDefault;
            return (
              <TouchableOpacity
                key={addr.id}
                onPress={() => {
                  setLiveLocation(null);
                  setSelectedAddressId(addr.id);
                  router.back();
                }}
                activeOpacity={0.85}
                className={`gap-2 rounded-[16px] border p-4 ${
                  isActive
                    ? "border-chovia-green bg-emerald-50/60"
                    : "border-transparent bg-chovia-card"
                }`}
              >
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <PinIcon size={18} color={COLORS.primary} />
                    <Text className="font-manrope-semibold text-[15px] text-chovia-deep">
                      {addr.label}
                    </Text>
                  </View>
                  {addr.isDefault && (
                    <View className="rounded-full bg-chovia-green px-2.5 py-0.5">
                      <Text className="font-manrope-medium text-[10px] text-white">Default</Text>
                    </View>
                  )}
                </View>

                <Text className="font-manrope text-[13px] leading-[19px] text-chovia-muted">
                  {addr.addressText}
                </Text>

                <View className="mt-1 flex-row items-center gap-4">
                  {!addr.isDefault && (
                    <TouchableOpacity
                      onPress={() => void setDefaultAddress.mutate(addr.id)}
                      disabled={setDefaultAddress.isPending}
                    >
                      <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                        Set as default
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    onPress={() => handleDelete(addr.id, addr.label)}
                    disabled={deleteAddress.isPending}
                  >
                    <Text className="font-manrope-medium text-[12px] text-chovia-error">
                      Delete
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      <View className="border-t border-chovia-border bg-chovia-card px-5 py-4">
        <Button
          label="Add New Address"
          onPress={() => router.push("/profile/address-details")}
        />
      </View>
    </SafeAreaView>
  );
}
