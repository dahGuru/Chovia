import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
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
import { PinIcon, SearchIcon } from "../../components/Icons";
import { InputField } from "../../components/InputField";
import { useCreateAddress } from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import {
  CustomerLocationError,
  locationService,
  type PlacePredictionDto,
} from "../../services/locationService";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";

function createSessionToken(): string {
  return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function CustomerAddressDetailsScreen() {
  const createAddress = useCreateAddress();
  const setSelectedAddressId = useLocationStore((s) => s.setSelectedAddressId);
  const setLiveLocation = useLocationStore((s) => s.setLiveLocation);

  const [label, setLabel] = useState("Home");
  const [searchInput, setSearchInput] = useState("");
  const [predictions, setPredictions] = useState<PlacePredictionDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<{
    addressText: string;
    placeId?: string | null;
    latitude: number;
    longitude: number;
  } | null>(null);

  useEffect(() => {
    void locationService
      .getMapConfig()
      .then(setMapConfig)
      .catch(() => undefined);
  }, []);

  const sessionTokenRef = useRef<string>(createSessionToken());
  const skipNextSearchRef = useRef(false);

  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const q = searchInput.trim();
    if (q.length < 2) {
      setPredictions([]);
      return;
    }

    const timer = setTimeout(() => {
      setSearching(true);
      void locationService
        .autocomplete(q, sessionTokenRef.current)
        .then((list) => setPredictions(list))
        .catch(() => setPredictions([]))
        .finally(() => setSearching(false));
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const handleSelectPrediction = async (prediction: PlacePredictionDto) => {
    setErrorMsg(null);
    setPredictions([]);
    setResolving(true);
    try {
      const details = await locationService.getPlaceDetails(
        prediction.placeId,
        sessionTokenRef.current
      );
      sessionTokenRef.current = createSessionToken();
      skipNextSearchRef.current = true;
      setSearchInput(details.formattedAddress);
      setSelectedLocation({
        addressText: details.formattedAddress,
        placeId: details.placeId,
        latitude: Number(details.latitude.toFixed(6)),
        longitude: Number(details.longitude.toFixed(6)),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : "Could not resolve selected Nigerian address."
      );
    } finally {
      setResolving(false);
    }
  };

  const applyReverseGeocode = async (lat: number, lng: number) => {
    setErrorMsg(null);
    setResolving(true);
    try {
      const geocoded = await locationService.reverseGeocode(lat, lng);
      skipNextSearchRef.current = true;
      setSearchInput(geocoded.formattedAddress);
      setPredictions([]);
      setSelectedLocation({
        addressText: geocoded.formattedAddress,
        placeId: geocoded.placeId ?? null,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Only locations within Nigeria can be saved."
      );
    } finally {
      setResolving(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    setErrorMsg(null);
    setResolving(true);
    try {
      const coords = await locationService.getCurrentCoordinates(true);
      await applyReverseGeocode(coords.latitude, coords.longitude);
    } catch (err) {
      setResolving(false);
      if (err instanceof CustomerLocationError && err.code === "PERMISSION_BLOCKED") {
        Alert.alert("Location Permission Blocked", err.message, [
          { text: "Cancel", style: "cancel" },
          { text: "Open Settings", onPress: () => void locationService.openDeviceSettings() },
        ]);
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Unable to acquire current location.");
      }
    }
  };

  const reverseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSelectCoordinates = (coords: { latitude: number; longitude: number }) => {
    if (resolving) return;
    if (reverseTimerRef.current) {
      clearTimeout(reverseTimerRef.current);
    }
    reverseTimerRef.current = setTimeout(() => {
      void applyReverseGeocode(coords.latitude, coords.longitude);
    }, 250);
  };

  const handleSave = async () => {
    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setErrorMsg("Enter an address label (e.g. Home, Office).");
      return;
    }
    if (!selectedLocation) {
      setErrorMsg("Search and select a verified Nigerian address or use your current location.");
      return;
    }

    setErrorMsg(null);
    try {
      const created = await createAddress.mutateAsync({
        label: cleanLabel,
        addressText: selectedLocation.addressText,
        ...(selectedLocation.placeId ? { placeId: selectedLocation.placeId } : {}),
        latitude: selectedLocation.latitude,
        longitude: selectedLocation.longitude,
        isDefault: true,
      });
      setLiveLocation(null);
      setSelectedAddressId(created.id);
      router.back();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Failed to save address.");
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-chovia-background" edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScreenHeader title="Add Delivery Address" />
        <ScrollView className="flex-1 px-5" contentContainerClassName="pt-4 pb-8 gap-4">
          {errorMsg && (
            <View className="rounded-[12px] border border-red-200 bg-red-50 p-3">
              <Text className="font-manrope text-[13px] text-chovia-error">{errorMsg}</Text>
            </View>
          )}

          <InputField
            label="Address Label"
            placeholder="Home, Office, Hostel..."
            leadingIcon={<PinIcon size={18} />}
            value={label}
            onChangeText={setLabel}
          />

          <View className="gap-2">
            <View className="flex-row items-center justify-between">
              <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                Search Nigerian Address
              </Text>
              <TouchableOpacity
                onPress={() => void handleUseCurrentLocation()}
                disabled={resolving}
              >
                <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                  Use Current Location
                </Text>
              </TouchableOpacity>
            </View>

            <View className="h-[48px] flex-row items-center gap-2 rounded-[14px] border border-[#CBD8D1] bg-chovia-card px-3.5">
              <SearchIcon size={18} color={COLORS.subtle} />
              <TextInput
                value={searchInput}
                onChangeText={setSearchInput}
                placeholder="Search street, estate, or area in Nigeria..."
                placeholderTextColor={COLORS.subtle}
                className="flex-1 font-manrope text-[14px] text-chovia-deep"
              />
              {(searching || resolving) && (
                <ActivityIndicator size="small" color={COLORS.primary} />
              )}
            </View>

            {predictions.length > 0 && (
              <View className="overflow-hidden rounded-[14px] border border-[#CBD8D1] bg-chovia-card">
                {predictions.map((pred) => (
                  <TouchableOpacity
                    key={pred.placeId}
                    onPress={() => void handleSelectPrediction(pred)}
                    className="border-b border-chovia-border px-3.5 py-3 last:border-b-0"
                  >
                    <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                      {pred.mainText}
                    </Text>
                    <Text className="font-manrope text-[11px] text-chovia-muted">
                      {pred.secondaryText}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {selectedLocation && (
            <View className="gap-3 rounded-[16px] bg-chovia-card p-4">
              <Text className="font-manrope-semibold text-[13px] text-chovia-deep">
                Verified Map Location (Nigeria)
              </Text>

              <ChoviaMapView
                config={mapConfig}
                center={{
                  latitude: selectedLocation.latitude,
                  longitude: selectedLocation.longitude,
                }}
                markers={[
                  {
                    id: "selected-address",
                    latitude: selectedLocation.latitude,
                    longitude: selectedLocation.longitude,
                    title: selectedLocation.addressText,
                    kind: "pin",
                  },
                ]}
                onSelectCoordinates={handleSelectCoordinates}
                loading={resolving}
              />

              <Text className="font-manrope-medium text-[13px] text-chovia-deep">
                {selectedLocation.addressText}
              </Text>
              <Text className="font-manrope text-[11px] text-chovia-subtle">
                Synced Coordinates: {selectedLocation.latitude.toFixed(6)},{" "}
                {selectedLocation.longitude.toFixed(6)}
              </Text>
            </View>
          )}

          <View className="mt-2">
            <Button
              label="Save Address"
              onPress={() => void handleSave()}
              disabled={!selectedLocation || resolving}
              loading={createAddress.isPending}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
