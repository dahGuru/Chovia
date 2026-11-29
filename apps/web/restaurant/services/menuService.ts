"use client";

import { api } from "./api";
import type {
  CreateMenuCategoryRequest,
  CreateMenuItemRequest,
  MenuCategoryDto,
  MenuCategoryWithItemsDto,
  MenuItemDto,
  UpdateMenuCategoryRequest,
  UpdateMenuItemRequest,
} from "../types/restaurant-portal";

export const menuService = {
  async getMenu(restaurantId: string): Promise<MenuCategoryWithItemsDto[]> {
    const { data } = await api.get<MenuCategoryWithItemsDto[]>(
      `/restaurants/${restaurantId}/menu`
    );
    return data;
  },

  async createCategory(
    restaurantId: string,
    payload: CreateMenuCategoryRequest
  ): Promise<MenuCategoryDto> {
    const { data } = await api.post<MenuCategoryDto>(
      `/restaurants/${restaurantId}/categories`,
      payload
    );
    return data;
  },

  async updateCategory(
    restaurantId: string,
    categoryId: string,
    payload: UpdateMenuCategoryRequest
  ): Promise<MenuCategoryDto> {
    const { data } = await api.patch<MenuCategoryDto>(
      `/restaurants/${restaurantId}/categories/${categoryId}`,
      payload
    );
    return data;
  },

  async deleteCategory(restaurantId: string, categoryId: string): Promise<{ success: boolean }> {
    const { data } = await api.delete<{ success: boolean }>(
      `/restaurants/${restaurantId}/categories/${categoryId}`
    );
    return data;
  },

  async createMenuItem(
    restaurantId: string,
    payload: CreateMenuItemRequest
  ): Promise<MenuItemDto> {
    const { data } = await api.post<MenuItemDto>(`/restaurants/${restaurantId}/items`, payload);
    return data;
  },

  async updateMenuItem(
    restaurantId: string,
    itemId: string,
    payload: UpdateMenuItemRequest
  ): Promise<MenuItemDto> {
    const { data } = await api.patch<MenuItemDto>(
      `/restaurants/${restaurantId}/items/${itemId}`,
      payload
    );
    return data;
  },

  async toggleItemAvailability(
    restaurantId: string,
    itemId: string,
    availability: "AVAILABLE" | "UNAVAILABLE"
  ): Promise<MenuItemDto> {
    const { data } = await api.patch<MenuItemDto>(
      `/restaurants/${restaurantId}/items/${itemId}/availability`,
      { availability }
    );
    return data;
  },

  async deleteMenuItem(restaurantId: string, itemId: string): Promise<{ success: boolean }> {
    const { data } = await api.delete<{ success: boolean }>(
      `/restaurants/${restaurantId}/items/${itemId}`
    );
    return data;
  },
};
