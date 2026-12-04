"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { useAuthStore } from "../store/useAuthStore";
import { ENV } from "../utils/env";

export function getRealtimeBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/api\/v\d+\/?$/, "");
}

export function useRestaurantRealtime(): void {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accessToken = useAuthStore((s) => s.accessToken);
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (!isAuthenticated || !accessToken || role !== "RESTAURANT_STAFF") {
      return;
    }

    const socket = io(getRealtimeBaseUrl(ENV.apiBaseUrl), {
      transports: ["websocket", "polling"],
      auth: (cb) => {
        const latest = useAuthStore.getState().accessToken;
        cb({ token: latest ?? accessToken });
      },
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    const invalidateOrdersAndMetrics = () => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["restaurants"] });
    };

    const invalidateMenu = () => {
      void queryClient.invalidateQueries({ queryKey: ["menu"] });
    };

    socket.on("order.created", invalidateOrdersAndMetrics);
    socket.on("order.status.updated", invalidateOrdersAndMetrics);
    socket.on("order.cancelled", invalidateOrdersAndMetrics);
    socket.on("settlement.status.updated", invalidateOrdersAndMetrics);
    socket.on("menu.stock.updated", invalidateMenu);

    socket.io.on("reconnect", () => {
      invalidateOrdersAndMetrics();
      invalidateMenu();
    });

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [isAuthenticated, accessToken, role, queryClient]);
}
