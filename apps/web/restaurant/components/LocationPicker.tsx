"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MapClientConfig, MappingCapabilityProvider } from "@chovia/types";
import {
  Button,
  ChoviaMap,
  FormField,
  Input,
  LoadingSpinner,
  MapPinIcon,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import {
  formatLocationApiError,
  isLocationRequestCancelled,
  locationService,
  type PlacePredictionDto,
} from "../services/locationService";

export interface SelectedLocationValue {
  address: string;
  placeId?: string | null;
  placeProvider?: MappingCapabilityProvider | null;
  latitude: number;
  longitude: number;
}

interface LocationPickerProps {
  value: SelectedLocationValue;
  onChange: (next: SelectedLocationValue) => void;
  disabled?: boolean;
  label?: string;
}

function createSessionToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function LocationPicker({
  value,
  onChange,
  disabled = false,
  label = "Nigerian Store Address",
}: LocationPickerProps) {
  const toast = useToast();
  const [searchText, setSearchText] = useState(value.address);
  const [predictions, setPredictions] = useState<PlacePredictionDto[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const sessionTokenRef = useRef<string>(createSessionToken());
  const skipSearchRef = useRef(false);
  const searchSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void locationService
      .getMapConfig()
      .then(setMapConfig)
      .catch(() => {
        setMapConfig(null);
      });
  }, []);

  useEffect(() => {
    skipSearchRef.current = true;
    setSearchText(value.address);
  }, [value.address]);

  const runAutocomplete = useCallback(async (queryText: string) => {
    const q = queryText.trim();
    if (q.length < 2) {
      abortControllerRef.current?.abort();
      searchSeqRef.current += 1;
      setPredictions([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      setDropdownOpen(false);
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
      setDropdownOpen(true);
    } catch (err) {
      if (isLocationRequestCancelled(err) || seq !== searchSeqRef.current) return;
      setPredictions([]);
      setHasSearched(true);
      setDropdownOpen(false);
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
    if (disabled || skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }

    const q = searchText.trim();
    if (q.length < 2) {
      abortControllerRef.current?.abort();
      searchSeqRef.current += 1;
      setPredictions([]);
      setSearching(false);
      setHasSearched(false);
      setSearchError(null);
      setDropdownOpen(false);
      return;
    }

    const timer = setTimeout(() => {
      void runAutocomplete(q);
    }, 300);

    return () => {
      clearTimeout(timer);
    };
  }, [searchText, disabled, runAutocomplete]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSelectPrediction = async (prediction: PlacePredictionDto) => {
    abortControllerRef.current?.abort();
    searchSeqRef.current += 1;
    setDropdownOpen(false);
    setHasSearched(false);
    setSearchError(null);
    setPredictions([]);
    setSearching(false);
    setResolving(true);
    try {
      const details = await locationService.getPlaceDetails(
        prediction.placeId,
        sessionTokenRef.current
      );
      sessionTokenRef.current = createSessionToken();
      skipSearchRef.current = true;
      setSearchText(details.formattedAddress);
      onChange({
        address: details.formattedAddress,
        placeId: details.placeId,
        placeProvider: details.placeProvider ?? prediction.placeProvider ?? null,
        latitude: Number(details.latitude.toFixed(6)),
        longitude: Number(details.longitude.toFixed(6)),
      });
    } catch (err) {
      toast.error(
        "Location selection failed",
        formatLocationApiError(err, normalizeApiError(err).message)
      );
    } finally {
      setResolving(false);
    }
  };

  const applyReverseGeocode = useCallback(
    async (lat: number, lng: number) => {
      setResolving(true);
      try {
        const result = await locationService.reverseGeocode(lat, lng);
        skipSearchRef.current = true;
        setSearchText(result.formattedAddress);
        onChange({
          address: result.formattedAddress,
          placeId: result.placeId ?? null,
          placeProvider: result.placeProvider ?? null,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
        });
      } catch (err) {
        toast.error("Reverse geocoding failed", normalizeApiError(err).message);
      } finally {
        setResolving(false);
      }
    },
    [onChange, toast]
  );

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error("Location unavailable", "Browser geolocation is not supported.");
      return;
    }
    setResolving(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void applyReverseGeocode(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setResolving(false);
        toast.error("Location unavailable", "Allow browser location access or search above.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-[#E2EBE6] bg-[#F5F7F6] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-[#0D2621]">{label}</p>
          <p className="text-[11px] text-[#64786E]">
            Nigeria-only selection. Address and map coordinates always stay synchronized.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || resolving}
          leftIcon={<MapPinIcon size={14} />}
          onClick={handleUseCurrentLocation}
        >
          Use Current Location
        </Button>
      </div>

      <div className="relative">
        <FormField label="Search Nigerian Address" htmlFor="nigerian-places-search" required>
          <Input
            id="nigerian-places-search"
            value={searchText}
            disabled={disabled}
            onChange={(e) => setSearchText(e.target.value)}
            onFocus={() => {
              if (predictions.length > 0) setDropdownOpen(true);
            }}
            placeholder="Start typing street, area, or landmark in Nigeria..."
            autoComplete="off"
          />
        </FormField>

        {(searching || resolving) && (
          <div className="mt-1 flex items-center gap-2 text-xs text-[#52665F]">
            <LoadingSpinner className="h-4 w-4" />
            <span>{resolving ? "Synchronizing address & coordinates..." : "Searching Nigerian places..."}</span>
          </div>
        )}

        {searchError && (
          <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => void runAutocomplete(searchText)}
              className="shrink-0 font-semibold text-[#0D2621] underline hover:no-underline"
            >
              Retry
            </button>
          </div>
        )}

        {dropdownOpen && predictions.length > 0 && (
          <div className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-[#CBD8D1] bg-white shadow-lg">
            {predictions.map((pred) => (
              <button
                key={pred.placeId}
                type="button"
                onClick={() => void handleSelectPrediction(pred)}
                className="flex w-full flex-col border-b border-[#F0F4F2] px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-[#F5F7F6]"
              >
                <span className="text-xs font-semibold text-[#0D2621]">{pred.mainText}</span>
                <span className="text-[11px] text-[#64786E]">{pred.secondaryText}</span>
              </button>
            ))}
          </div>
        )}

        {dropdownOpen &&
          !searching &&
          !searchError &&
          hasSearched &&
          searchText.trim().length >= 2 &&
          predictions.length === 0 && (
            <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-[#CBD8D1] bg-white px-3.5 py-2.5 text-xs text-[#64786E] shadow-lg">
              No matching Nigerian locations found. Try a street, landmark, or area name.
            </div>
          )}
      </div>

      {/* Interactive Map Pin Preview */}
      <div className="space-y-1.5">
        <p className="text-[11px] text-[#52665F]">
          Click anywhere on the map to move the store pin and reverse-geocode
        </p>

        <ChoviaMap
          config={mapConfig}
          center={{ latitude: value.latitude, longitude: value.longitude }}
          markers={[
            {
              id: "restaurant-pin",
              latitude: value.latitude,
              longitude: value.longitude,
              title: value.address || "Store Location",
              kind: "restaurant",
            },
          ]}
          interactive={!disabled}
          loading={resolving}
          onSelectCoordinates={(coords) => {
            if (!disabled && !resolving) {
              void applyReverseGeocode(coords.latitude, coords.longitude);
            }
          }}
          heightClassName="h-56"
          ariaLabel="Interactive store location map"
        />
      </div>

      {/* Synchronized Coordinate Readout */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-[#E2EBE6] bg-white px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#64786E]">
            Synced Latitude
          </p>
          <p className="chovia-tabular text-xs font-semibold text-[#0D2621]">
            {value.latitude.toFixed(6)}
          </p>
        </div>
        <div className="rounded-lg border border-[#E2EBE6] bg-white px-3 py-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[#64786E]">
            Synced Longitude
          </p>
          <p className="chovia-tabular text-xs font-semibold text-[#0D2621]">
            {value.longitude.toFixed(6)}
          </p>
        </div>
      </div>
    </div>
  );
}
