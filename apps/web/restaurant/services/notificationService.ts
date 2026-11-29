"use client";

import { api } from "./api";
import type { NotificationDto } from "../types/restaurant-portal";

export const notificationService = {
  async listNotifications(): Promise<NotificationDto[]> {
    const { data } = await api.get<NotificationDto[]>("/notifications");
    return data;
  },

  async markAsRead(notificationId: string): Promise<NotificationDto> {
    const { data } = await api.patch<NotificationDto>(`/notifications/${notificationId}/read`, {});
    return data;
  },

  async markAllAsRead(): Promise<{ count: number; success: boolean }> {
    const { data } = await api.patch<{ count: number; success: boolean }>(
      "/notifications/read-all",
      {}
    );
    return data;
  },
};
