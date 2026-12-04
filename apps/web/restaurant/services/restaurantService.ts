"use client";

import { api } from "./api";
import type {
  CreateIdentityChangeRequest,
  CreateRestaurantRequest,
  CuisineCategoryDto,
  GlobalCategoryDto,
  IdentityChangeRequestDto,
  OperatingHourEntry,
  PaginatedRestaurantReviewsDto,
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

  async listSettlements(restaurantId: string, page = 1, limit = 20) {
    const { data } = await api.get<{
      items: Array<{
        id: string;
        periodStart: string;
        periodEnd: string;
        grossMinor: number;
        commissionMinor: number;
        adjustmentMinor: number;
        netPayableMinor: number;
        currency: string;
        status: string;
        payoutReference: string | null;
        reviewReason: string | null;
        failureReason: string | null;
        completedAt: string | null;
        createdAt: string;
        lineCount?: number;
      }>;
      total: number;
      page: number;
      limit: number;
      totalPages: number;
    }>(`/restaurants/${restaurantId}/settlements`, { params: { page, limit } });
    return data;
  },

  async getSettlementDetail(restaurantId: string, settlementId: string) {
    const { data } = await api.get<{
      id: string;
      periodStart: string;
      periodEnd: string;
      grossMinor: number;
      commissionMinor: number;
      netPayableMinor: number;
      status: string;
      payoutReference: string | null;
      lines?: Array<{
        id: string;
        orderId: string;
        orderNumber?: string;
        grossMinor: number;
        commissionMinor: number;
        netPayableMinor: number;
      }>;
    }>(`/restaurants/${restaurantId}/settlements/${settlementId}`);
    return data;
  },

  async listBanks(): Promise<Array<{ name: string; code: string }>> {
    const { data } = await api.get<{ banks: Array<{ name: string; code: string }> }>("/wallet/banks");
    return data.banks;
  },

  async listBankAccounts(restaurantId: string) {
    const { data } = await api.get<{
      accounts: Array<{
        id: string;
        bankName: string;
        accountNumber: string;
        accountName: string | null;
        isDefault: boolean;
        status: string;
        createdAt: string;
      }>;
    }>(`/restaurants/${restaurantId}/bank-accounts`);
    return data.accounts;
  },

  async addBankAccount(
    restaurantId: string,
    payload: { bankCode: string; accountNumber: string },
    idempotencyKey: string
  ) {
    const { data } = await api.post(`/restaurants/${restaurantId}/bank-accounts`, payload, {
      headers: { "Idempotency-Key": idempotencyKey },
    });
    return data;
  },

  async getManagedReviews(
    restaurantId: string,
    params?: { page?: number; limit?: number; rating?: number }
  ): Promise<PaginatedRestaurantReviewsDto> {
    const { data } = await api.get<PaginatedRestaurantReviewsDto>(
      `/restaurants/${restaurantId}/reviews/manage`,
      { params }
    );
    return data;
  },
};
