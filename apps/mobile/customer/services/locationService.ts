import axios from "axios";
import * as Location from "expo-location";
import { Linking } from "react-native";
import type {
  GeoCoordinates,
  MapClientConfig,
  MapStack,
  MappingCapabilityProvider,
  NearbyPlaceResult,
  NearbySearchParams,
  NearbySearchResponse,
  ProviderCapabilityMap,
  RouteCalculationResult,
} from "@chovia/types";
import { api, normalizeApiError } from "./api";

export type { GeoCoordinates, NearbyPlaceResult, NearbySearchParams, NearbySearchResponse };

export interface PlacePredictionDto {
  placeId: string;
  placeProvider?: MappingCapabilityProvider;
  description: string;
  mainText: string;
  secondaryText: string;
}

export interface PlaceDetailsDto {
  placeId: string;
  placeProvider?: MappingCapabilityProvider;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  countryCode: string;
}

export interface ReverseGeocodeDto {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  placeId?: string | null;
  placeProvider?: MappingCapabilityProvider | null;
  countryCode?: string;
}

export type PermissionCheckResult = {
  status: "granted" | "denied" | "undetermined";
  canAskAgain: boolean;
};

export class CustomerLocationError extends Error {
  public readonly code: "PERMISSION_DENIED" | "PERMISSION_BLOCKED" | "SERVICES_DISABLED" | "UNAVAILABLE";

  constructor(
    code: "PERMISSION_DENIED" | "PERMISSION_BLOCKED" | "SERVICES_DISABLED" | "UNAVAILABLE",
    message: string
  ) {
    super(message);
    this.name = "CustomerLocationError";
    this.code = code;
  }
}

export function isLocationRequestCancelled(error: unknown): boolean {
  if (axios.isCancel(error)) return true;
  if (error && typeof error === "object") {
    const record = error as { code?: string; name?: string };
    if (
      record.code === "ERR_CANCELED" ||
      record.name === "AbortError" ||
      record.name === "CanceledError"
    ) {
      return true;
    }
  }
  return false;
}

export function formatLocationApiError(error: unknown, fallback: string): string {
  const normalized = normalizeApiError(error);
  if (normalized.code === "MAPPING_CAPABILITY_UNSUPPORTED") {
    return "This location operation is not supported by the active map provider.";
  }
  if (normalized.code === "MAPPING_PROVIDER_TIMEOUT" || normalized.code === "TIMEOUT_ERROR") {
    return "Location search timed out. Please check your connection and try again.";
  }
  if (normalized.code === "NETWORK_ERROR") {
    return "No internet connection. Please check your network and retry.";
  }
  return normalized.message || fallback;
}

export const locationService = {
  async getForegroundPermissionStatus(): Promise<PermissionCheckResult> {
    const res = await Location.getForegroundPermissionsAsync();
    const status =
      res.status === Location.PermissionStatus.GRANTED
        ? "granted"
        : res.status === Location.PermissionStatus.DENIED
          ? "denied"
          : "undetermined";
    return {
      status,
      canAskAgain: res.canAskAgain ?? true,
    };
  },

  async requestForegroundPermission(): Promise<PermissionCheckResult> {
    const res = await Location.requestForegroundPermissionsAsync();
    const status =
      res.status === Location.PermissionStatus.GRANTED
        ? "granted"
        : res.status === Location.PermissionStatus.DENIED
          ? "denied"
          : "undetermined";
    return {
      status,
      canAskAgain: res.canAskAgain ?? true,
    };
  },

  async openDeviceSettings(): Promise<void> {
    await Linking.openSettings();
  },

  async getCurrentCoordinates(requestIfUndetermined = false): Promise<GeoCoordinates> {
    let perm = await locationService.getForegroundPermissionStatus();
    if (perm.status !== "granted" && requestIfUndetermined && perm.canAskAgain) {
      perm = await locationService.requestForegroundPermission();
    }

    if (perm.status !== "granted") {
      throw new CustomerLocationError(
        perm.canAskAgain ? "PERMISSION_DENIED" : "PERMISSION_BLOCKED",
        perm.canAskAgain
          ? "Location access is required to detect your current delivery location."
          : "Location access was permanently denied. Enable location in your device settings."
      );
    }

    try {
      const enabled = await Location.hasServicesEnabledAsync();
      if (!enabled) {
        throw new CustomerLocationError(
          "SERVICES_DISABLED",
          "Device GPS / Location Services are turned off. Please enable them to detect your location."
        );
      }
    } catch (err) {
      if (err instanceof CustomerLocationError) throw err;
    }

    try {
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const { latitude, longitude } = pos.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new CustomerLocationError("UNAVAILABLE", "Unable to acquire valid GPS coordinates.");
      }
      return { latitude, longitude };
    } catch (err) {
      if (err instanceof CustomerLocationError) throw err;
      throw new CustomerLocationError(
        "UNAVAILABLE",
        err instanceof Error ? err.message : "Unable to obtain your current GPS position."
      );
    }
  },

  async autocomplete(
    input: string,
    sessionToken?: string,
    signal?: AbortSignal
  ): Promise<PlacePredictionDto[]> {
    const { data } = await api.get<{ predictions: PlacePredictionDto[] }>(
      "/locations/autocomplete",
      {
        params: {
          input,
          ...(sessionToken ? { sessionToken } : {}),
        },
        ...(signal ? { signal } : {}),
      }
    );
    return data.predictions;
  },

  async getPlaceDetails(placeId: string, sessionToken?: string): Promise<PlaceDetailsDto> {
    const { data } = await api.get<PlaceDetailsDto>("/locations/place-details", {
      params: {
        placeId,
        ...(sessionToken ? { sessionToken } : {}),
      },
    });
    return data;
  },

  async reverseGeocode(latitude: number, longitude: number): Promise<ReverseGeocodeDto> {
    const { data } = await api.get<ReverseGeocodeDto>("/locations/reverse-geocode", {
      params: { latitude, longitude },
    });
    return data;
  },

  async nearbySearch(
    params: NearbySearchParams,
    signal?: AbortSignal
  ): Promise<NearbySearchResponse> {
    const { data } = await api.get<NearbySearchResponse>("/locations/nearby", {
      params: {
        lat: params.latitude,
        lon: params.longitude,
        ...(params.radiusMeters !== undefined ? { radius: params.radiusMeters } : {}),
        ...(params.category ? { category: params.category } : {}),
        ...(params.keyword ? { keyword: params.keyword } : {}),
        ...(params.limit !== undefined ? { limit: params.limit } : {}),
      },
      ...(signal ? { signal } : {}),
    });
    return data;
  },

  async getCapabilities(): Promise<{
    stack: MapStack;
    provider: MappingCapabilityProvider;
    capabilities: ProviderCapabilityMap;
  }> {
    const { data } = await api.get<{
      stack: MapStack;
      provider: MappingCapabilityProvider;
      capabilities: ProviderCapabilityMap;
    }>("/locations/capabilities");
    return data;
  },

  async getMapConfig(): Promise<MapClientConfig> {
    const { data } = await api.get<MapClientConfig>("/locations/config");
    return data;
  },

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    const { data } = await api.post<RouteCalculationResult>("/locations/route", {
      origin,
      destination,
    });
    return data;
  },
};
