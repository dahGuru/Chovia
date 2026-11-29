"use client";

import type {
  GeoCoordinates,
  MapClientConfig,
  MappingCapabilityProvider,
  RouteCalculationResult,
} from "@chovia/types";
import { api } from "./api";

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

export const locationService = {
  async autocomplete(input: string, sessionToken?: string): Promise<PlacePredictionDto[]> {
    const { data } = await api.get<{ predictions: PlacePredictionDto[] }>(
      "/locations/autocomplete",
      {
        params: {
          input,
          ...(sessionToken ? { sessionToken } : {}),
        },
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
