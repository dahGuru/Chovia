import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { router, useLocalSearchParams } from "expo-router";
import type { MapClientConfig, MappingCapabilityProvider } from "@chovia/types";
import { ScreenHeader } from "../../components/AccountHeader";
import { Button } from "../../components/Button";
import { ChoviaMapView } from "../../components/ChoviaMapView";
import { PinIcon, SearchIcon } from "../../components/Icons";
import { InputField } from "../../components/InputField";
import { useCreateAddress } from "../../hooks/useCustomerQueries";
import { ApiClientError } from "../../services/api";
import {
  CustomerLocationError,
  formatLocationApiError,
  isLocationRequestCancelled,
  locationService,
  type PlacePredictionDto,
} from "../../services/locationService";
import { useAuthStore } from "../../store/useAuthStore";
import { useLocationStore } from "../../store/useLocationStore";
import { COLORS } from "../../utils/theme";

function createSessionToken(): string {
  return `addr_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export default function CustomerAddressDetailsScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const isFirstLaunch = mode === "first-launch";
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const createAddress = useCreateAddress();
  const setSelectedAddressId = useLocationStore((s) => s.setSelectedAddressId);
  const setLiveLocation = useLocationStore((s) => s.setLiveLocation);
  const markPromptCompleted = useLocationStore((s) => s.markPromptCompleted);

  const [label, setLabel] = useState("Home");
  const [searchInput, setSearchInput] = useState("");
  const [predictions, setPredictions] = useState<PlacePredictionDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const [selectedLocation, setSelectedLocation] = useState<{
    addressText: string;
    placeId?: string | null;
    placeProvider?: MappingCapabilityProvider | null;
    latitude: number;
    longitude: number;
  } | null>(null);

  useEffect(() => {
    void locationService
      .getMapConfig()
      .then(setMapConfig)
      .catch(() => {
        setMapConfig(null);
      });
  }, []);

  const sessionTokenRef = useRef<string>(createSessionToken());
  const skipNextSearchRef = useRef(false);
  const searchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const runAutocomplete = useCallback(async (queryText: string) => {
    const q = queryText.trim();
    if (q.length < 2) {
      abortControllerRef.current?.abort();
      setPredictions([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const seq = ++searchSeqRef.current;

    setSearching(true);
    setSearchError(null);

    try {
      const list = await locationService.autocomplete(q, sessionTokenRef.current, controller.signal);
      if (seq !== searchSeqRef.current) return;
      setPredictions(list);
      setHasSearched(true);
    } catch (err) {
      if (isLocationRequestCancelled(err) || seq !== searchSeqRef.current) return;
      setPredictions([]);
      setHasSearched(true);
      setSearchError(
        formatLocationApiError(err, "Unable to search Nigerian locations right now.")
      );
    } finally {
      if (seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  }, []);

  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const q = searchInput.trim();
    if (q.length < 2) {
      abortControllerRef.current?.abort();
      searchSeqRef.current += 1;
      setPredictions([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(() => {
      void runAutocomplete(q);
    }, 300);

    return () => {
      clearTimeout(timer);
    };
  }, [searchInput, runAutocomplete]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSelectPrediction = async (prediction: PlacePredictionDto) => {
    abortControllerRef.current?.abort();
    searchSeqRef.current += 1;
    setErrorMsg(null);
    setSearchError(null);
    setHasSearched(false);
    setPredictions([]);
    setSearching(false);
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
        placeProvider: details.placeProvider ?? prediction.placeProvider ?? null,
        latitude: Number(details.latitude.toFixed(6)),
        longitude: Number(details.longitude.toFixed(6)),
      });
    } catch (err) {
      setErrorMsg(
        formatLocationApiError(err, "Could not retrieve details for the selected Nigerian address.")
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
    if (!selectedLocation) {
      setErrorMsg("Search and select a verified Nigerian address or use your current location.");
      return;
    }

    setErrorMsg(null);

    if (!isAuthenticated) {
      setSelectedAddressId(null);
      setLiveLocation({
        addressText: selectedLocation.addressText,
        latitude: selectedLocation.latitude,
        longitude: selectedLocation.longitude,
        placeId: selectedLocation.placeId ?? null,
      });
      await markPromptCompleted();
      router.back();
      return;
    }

    const cleanLabel = label.trim();
    if (!cleanLabel) {
      setErrorMsg("Enter an address label (e.g. Home, Office).");
      return;
    }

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
      if (isFirstLaunch) {
        await markPromptCompleted();
      }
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
        <ScreenHeader
          title={isFirstLaunch && !isAuthenticated ? "Select Delivery Location" : "Add Delivery Address"}
        />
        <ScrollView className="flex-1 px-5" contentContainerClassName="pt-4 pb-8 gap-4">
          {errorMsg && (
            <View className="rounded-[12px] border border-red-200 bg-red-50 p-3">
              <Text className="font-manrope text-[13px] text-chovia-error">{errorMsg}</Text>
            </View>
          )}

          {isAuthenticated && (
            <InputField
              label="Address Label"
              placeholder="Home, Office, Hostel..."
              leadingIcon={<PinIcon size={18} />}
              value={label}
              onChangeText={setLabel}
            />
          )}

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

            {searchError && (
              <View className="flex-row items-center justify-between gap-2 rounded-[12px] border border-red-200 bg-red-50 px-3.5 py-2.5">
                <Text className="flex-1 font-manrope text-[12px] text-chovia-error">
                  {searchError}
                </Text>
                <TouchableOpacity onPress={() => void runAutocomplete(searchInput)}>
                  <Text className="font-manrope-semibold text-[12px] text-chovia-green">
                    Retry
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {!searching &&
              !searchError &&
              hasSearched &&
              searchInput.trim().length >= 2 &&
              predictions.length === 0 && (
                <View className="rounded-[12px] border border-chovia-border bg-chovia-card px-3.5 py-3">
                  <Text className="font-manrope text-[12px] text-chovia-muted">
                    No matching Nigerian locations found. Try a street, landmark, or area name.
                  </Text>
                </View>
              )}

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
              label={isAuthenticated ? "Save Address" : "Use This Location"}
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
