import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io, type Socket } from "socket.io-client";
import { tokenStorage } from "../services/tokenStorage";
import { useAuthStore } from "../store/useAuthStore";
import { ENV } from "../utils/env";

let sharedCustomerSocket: Socket | null = null;
const socketSubscribers = new Set<(socket: Socket | null) => void>();

function setSharedCustomerSocket(next: Socket | null): void {
  sharedCustomerSocket = next;
  for (const listener of socketSubscribers) {
    listener(next);
  }
}

export function getRealtimeBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/api\/v\d+\/?$/, "");
}

export function getCustomerSocket(): Socket | null {
  return sharedCustomerSocket;
}

export function useCustomerRealtime(): void {
  const queryClient = useQueryClient();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const userId = useAuthStore((s) => s.user?.id);

  useEffect(() => {
    if (!isAuthenticated || !userId || !ENV.apiBaseUrl) {
      if (sharedCustomerSocket) {
        sharedCustomerSocket.removeAllListeners();
        sharedCustomerSocket.disconnect();
        setSharedCustomerSocket(null);
      }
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

      const invalidateOrderData = (payload?: { data?: { orderId?: string } }) => {
        void queryClient.invalidateQueries({ queryKey: ["orders"] });
        const oid = payload?.data?.orderId;
        if (typeof oid === "string") {
          void queryClient.invalidateQueries({ queryKey: ["order", oid] });
          void queryClient.invalidateQueries({ queryKey: ["tracking", oid] });
        }
      };

      const invalidateWalletData = () => {
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      };

      socket.on("order.status.updated", invalidateOrderData);
      socket.on("payment.status.updated", invalidateOrderData);
      socket.on("delivery.assigned", invalidateOrderData);
      socket.on("delivery.status.updated", invalidateOrderData);
      socket.on("wallet.balance.updated", invalidateWalletData);
      socket.on("refund.status.updated", () => {
        invalidateWalletData();
        void queryClient.invalidateQueries({ queryKey: ["orders"] });
      });

      socket.io.on("reconnect", () => {
        void queryClient.invalidateQueries({ queryKey: ["orders"] });
        void queryClient.invalidateQueries({ queryKey: ["wallet"] });
      });

      setSharedCustomerSocket(socket);
    });

    return () => {
      cancelled = true;
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
        if (sharedCustomerSocket === socket) {
          setSharedCustomerSocket(null);
        }
      }
    };
  }, [isAuthenticated, userId, queryClient]);
}

export function subscribeOrderRoomOnSocket(
  socket: Socket | null,
  orderId: string,
  isAuthenticated: boolean,
): () => void {
  if (!isAuthenticated || !orderId || !socket) {
    return () => undefined;
  }

  const room = `order:${orderId}`;
  let hasJoinedCurrentConnection = false;

  const join = () => {
    if (!socket.connected || hasJoinedCurrentConnection) return;
    hasJoinedCurrentConnection = true;
    socket.emit("room.join", { room });
  };

  const handleDisconnect = () => {
    hasJoinedCurrentConnection = false;
  };

  if (socket.connected) {
    join();
  }
  socket.on("connect", join);
  socket.on("disconnect", handleDisconnect);

  return () => {
    socket.off("connect", join);
    socket.off("disconnect", handleDisconnect);
    if (socket.connected) {
      socket.emit("room.leave", { room });
    }
  };
}

export function useCustomerOrderRoom(orderId: string): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [socket, setSocket] = useState<Socket | null>(() => sharedCustomerSocket);

  useEffect(() => {
    setSocket(sharedCustomerSocket);
    const listener = (next: Socket | null) => setSocket(next);
    socketSubscribers.add(listener);
    return () => {
      socketSubscribers.delete(listener);
    };
  }, []);

  useEffect(() => {
    return subscribeOrderRoomOnSocket(socket, orderId, isAuthenticated);
  }, [isAuthenticated, orderId, socket]);
}
