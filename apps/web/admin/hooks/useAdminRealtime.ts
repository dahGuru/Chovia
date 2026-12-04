"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { useAdminAuthStore } from "../store/useAuthStore";
import { ENV } from "../utils/env";

export function getRealtimeBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/api\/v\d+\/?$/, "");
}

export function useAdminRealtime(): void {
  const queryClient = useQueryClient();
  const isAuthenticated = useAdminAuthStore((s) => s.isAuthenticated);
  const accessToken = useAdminAuthStore((s) => s.accessToken);
  const role = useAdminAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (!isAuthenticated || !accessToken || role !== "ADMIN") {
      return;
    }

    const socket = io(getRealtimeBaseUrl(ENV.apiBaseUrl), {
      transports: ["websocket", "polling"],
      auth: (cb) => {
        const latest = useAdminAuthStore.getState().accessToken;
        cb({ token: latest ?? accessToken });
      },
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    const invalidateAdminOps = () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "payments"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "refunds"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "walletRefunds"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "identityChangeRequests"] });
    };

    socket.on("order.created", invalidateAdminOps);
    socket.on("order.status.updated", invalidateAdminOps);
    socket.on("order.cancelled", invalidateAdminOps);
    socket.on("payment.reconciliation.required", invalidateAdminOps);
    socket.on("withdrawal.failed", invalidateAdminOps);
    socket.on("delivery.dispute.created", invalidateAdminOps);
    socket.on("operational.alert.created", invalidateAdminOps);
    socket.on("restaurant.identity.change.requested", invalidateAdminOps);
    socket.on("settlement.status.updated", invalidateAdminOps);
    socket.on("refund.status.updated", invalidateAdminOps);

    socket.io.on("reconnect", invalidateAdminOps);

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [isAuthenticated, accessToken, role, queryClient]);
}
