"use client";

import type { GeoCoordinates, MapClientConfig, RouteCalculationResult } from "@chovia/types";
import { adminApi } from "./api";

export const locationService = {
  async getMapConfig(): Promise<MapClientConfig> {
    const { data } = await adminApi.get<MapClientConfig>("/locations/config");
    return data;
  },

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    const { data } = await adminApi.post<RouteCalculationResult>("/locations/route", {
      origin,
      destination,
    });
    return data;
  },
};
