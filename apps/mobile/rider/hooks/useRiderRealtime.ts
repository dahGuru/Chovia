import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io, type Socket } from "socket.io-client";
import { tokenStorage } from "../services/tokenStorage";
import { useAuthStore } from "../store/useAuthStore";
import { ENV } from "../utils/env";

export function getRealtimeBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/api\/v\d+\/?$/, "");
}

export function useRiderRealtime(): void {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (!isAuthenticated || !userId || !ENV.apiBaseUrl) {
      return;
    }

    let cancelled = false;
    let socket: Socket | null = null;

    void tokenStorage.getAccessToken().then((token) => {
      if (cancelled || !token) return;

      socket = io(getRealtimeBaseUrl(ENV.apiBaseUrl), {
        transports: ["websocket", "polling"],
        auth: (cb) => {
          void tokenStorage.getAccessToken().then((latest) => {
            cb({ token: latest ?? token });
          });
        },
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1500,
      });

      const invalidateDeliveries = () => {
        void queryClient.invalidateQueries({ queryKey: ["rider", "available-deliveries"] });
        void queryClient.invalidateQueries({ queryKey: ["rider", "active-delivery"] });
        void queryClient.invalidateQueries({ queryKey: ["rider", "delivery-history"] });
        void queryClient.invalidateQueries({ queryKey: ["rider", "session-profile"] });
      };

      const invalidateWallet = () => {
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      };

      socket.on("delivery.assigned", invalidateDeliveries);
      socket.on("delivery.cancelled", invalidateDeliveries);
      socket.on("delivery.status.updated", invalidateDeliveries);
      socket.on("wallet.earnings.updated", invalidateWallet);
      socket.on("withdrawal.status.updated", invalidateWallet);

      socket.io.on("reconnect", () => {
        invalidateDeliveries();
        invalidateWallet();
      });
    });

    return () => {
      cancelled = true;
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, [isAuthenticated, userId, queryClient]);
}
