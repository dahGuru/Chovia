"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ToastProvider } from "@chovia/web-ui";
import { useAdminRealtime } from "../hooks/useAdminRealtime";
import { useAdminAuthStore } from "../store/useAuthStore";

function AdminRealtimeBridge() {
  useAdminRealtime();
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  const hydrate = useAdminAuthStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <QueryClientProvider client={queryClient}>
      <AdminRealtimeBridge />
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}
