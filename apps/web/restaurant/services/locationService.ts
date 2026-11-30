"use client";

import axios from "axios";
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
import { normalizeApiError } from "@chovia/web-ui";
import { api } from "./api";

export type { NearbyPlaceResult, NearbySearchParams, NearbySearchResponse };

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
    return "Location search timed out. Please try again.";
  }
  if (normalized.code === "NETWORK_ERROR") {
    return "Network unavailable. Check your internet connection and retry.";
  }
  return normalized.message || fallback;
}

export const locationService = {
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
