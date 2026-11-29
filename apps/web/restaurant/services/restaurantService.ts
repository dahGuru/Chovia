"use client";

import { api } from "./api";
import type {
  CreateIdentityChangeRequest,
  CreateRestaurantRequest,
  CuisineCategoryDto,
  GlobalCategoryDto,
  IdentityChangeRequestDto,
  OperatingHourEntry,
  RestaurantAvailability,
  RestaurantDto,
  RestaurantMetricsDto,
  UpdateRestaurantRequest,
} from "../types/restaurant-portal";

export const restaurantService = {
  async listMine(): Promise<RestaurantDto[]> {
    const { data } = await api.get<RestaurantDto[]>("/restaurants/mine");
    return data;
  },

  async createRestaurant(payload: CreateRestaurantRequest): Promise<RestaurantDto> {
    const { data } = await api.post<RestaurantDto>("/restaurants", payload);
    return data;
  },

  async getById(restaurantId: string): Promise<RestaurantDto> {
    const { data } = await api.get<RestaurantDto>(`/restaurants/${restaurantId}`);
    return data;
  },

  async updateRestaurant(
    restaurantId: string,
    payload: UpdateRestaurantRequest
  ): Promise<RestaurantDto> {
    const { data } = await api.patch<RestaurantDto>(`/restaurants/${restaurantId}`, payload);
    return data;
  },

  async updateAvailability(
    restaurantId: string,
    availability: RestaurantAvailability,
    manualClosure?: boolean
  ): Promise<RestaurantDto> {
    const { data } = await api.patch<RestaurantDto>(
      `/restaurants/${restaurantId}/availability`,
      {
        availability,
        ...(manualClosure !== undefined ? { manualClosure } : {}),
      }
    );
    return data;
  },

  async getOperatingHours(restaurantId: string): Promise<OperatingHourEntry[]> {
    const { data } = await api.get<OperatingHourEntry[]>(
      `/restaurants/${restaurantId}/operating-hours`
    );
    return data;
  },

  async upsertOperatingHours(
    restaurantId: string,
    hours: OperatingHourEntry[]
  ): Promise<OperatingHourEntry[]> {
    const { data } = await api.put<OperatingHourEntry[]>(
      `/restaurants/${restaurantId}/operating-hours`,
      { hours }
    );
    return data;
  },

  async getMetrics(restaurantId: string): Promise<RestaurantMetricsDto> {
    const { data } = await api.get<RestaurantMetricsDto>(`/restaurants/${restaurantId}/metrics`);
    return data;
  },

  async listCuisines(): Promise<CuisineCategoryDto[]> {
    const { data } = await api.get<CuisineCategoryDto[]>("/cuisines");
    return data;
  },

  async listGlobalCategories(kind?: "FOOD" | "DRINK"): Promise<GlobalCategoryDto[]> {
    const { data } = await api.get<GlobalCategoryDto[]>("/categories", {
      params: kind ? { kind } : undefined,
    });
    return data;
  },

  async listIdentityChangeRequests(restaurantId: string): Promise<IdentityChangeRequestDto[]> {
    const { data } = await api.get<IdentityChangeRequestDto[]>(
      `/restaurants/${restaurantId}/identity-change-requests`
    );
    return data;
  },

  async requestIdentityChange(
    restaurantId: string,
    payload: CreateIdentityChangeRequest
  ): Promise<IdentityChangeRequestDto> {
    const { data } = await api.post<IdentityChangeRequestDto>(
      `/restaurants/${restaurantId}/identity-change-requests`,
      payload
    );
    return data;
  },
};
