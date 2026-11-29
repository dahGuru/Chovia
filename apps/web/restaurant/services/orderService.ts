"use client";

import { api } from "./api";
import type {
  ListOrdersParams,
  OrderDto,
  PaginatedOrdersDto,
} from "../types/restaurant-portal";

export const orderService = {
  async listOrders(params: ListOrdersParams): Promise<PaginatedOrdersDto> {
    const { data } = await api.get<PaginatedOrdersDto>("/orders", {
      params: {
        ...(params.restaurantId ? { restaurantId: params.restaurantId } : {}),
        ...(params.status ? { status: params.status } : {}),
        ...(params.search?.trim() ? { search: params.search.trim() } : {}),
        page: params.page ?? 1,
        limit: params.limit ?? 20,
      },
    });
    return data;
  },

  async getOrderById(orderId: string): Promise<OrderDto> {
    const { data } = await api.get<OrderDto>(`/orders/${orderId}`);
    return data;
  },

  async acceptOrder(orderId: string): Promise<OrderDto> {
    const { data } = await api.post<OrderDto>(`/orders/${orderId}/accept`, {});
    return data;
  },

  async markOrderReady(orderId: string): Promise<OrderDto> {
    const { data } = await api.post<OrderDto>(`/orders/${orderId}/ready`, {});
    return data;
  },

  async rejectOrder(orderId: string, reason: string): Promise<OrderDto> {
    const { data } = await api.post<OrderDto>(`/orders/${orderId}/reject`, { reason });
    return data;
  },
};
