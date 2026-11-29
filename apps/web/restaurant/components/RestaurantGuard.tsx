"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  ErrorState,
  LoadingSpinner,
  UnauthorizedState,
  normalizeApiError,
} from "@chovia/web-ui";
import { useAuthStore } from "../store/useAuthStore";
import { useActiveRestaurant } from "../hooks/useRestaurantQueries";

export interface RestaurantGuardProps {
  children: ReactNode;
  requireRestaurant?: boolean;
}

export function RestaurantGuard({
  children,
  requireRestaurant = true,
}: RestaurantGuardProps) {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const logout = useAuthStore((s) => s.logout);

  const { restaurants, isLoading, isError, error, refetch } = useActiveRestaurant();

  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isHydrated, isAuthenticated, router]);

  useEffect(() => {
    if (
      requireRestaurant &&
      isHydrated &&
      isAuthenticated &&
      user?.role === "RESTAURANT_STAFF" &&
      user?.status === "ACTIVE" &&
      !isLoading &&
      !isError &&
      restaurants.length === 0
    ) {
      router.replace("/onboarding");
    }
  }, [
    requireRestaurant,
    isHydrated,
    isAuthenticated,
    user,
    isLoading,
    isError,
    restaurants.length,
    router,
  ]);

  if (!isHydrated || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Verifying your session..." />
      </div>
    );
  }

  if (user.role !== "RESTAURANT_STAFF") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6] p-4">
        <UnauthorizedState
          title="Restaurant staff access required"
          description="This portal is restricted to verified CHOVIA restaurant partners and staff."
          actionLabel="Sign out"
          onAction={() => {
            void logout().then(() => router.replace("/login"));
          }}
        />
      </div>
    );
  }

  if (user.status !== "ACTIVE") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6] p-4">
        <UnauthorizedState
          title="Account not active"
          description={`Your account status is currently ${user.status}. Verify your email or contact support to restore access.`}
          actionLabel="Sign out"
          onAction={() => {
            void logout().then(() => router.replace("/login"));
          }}
        />
      </div>
    );
  }

  if (!requireRestaurant) {
    return <>{children}</>;
  }

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Loading restaurant workspace..." />
      </div>
    );
  }

  if (isError) {
    const normalized = normalizeApiError(error);
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6] p-4">
        <ErrorState
          title="Could not load restaurant workspace"
          message={normalized.message}
          onRetry={refetch}
        />
      </div>
    );
  }

  if (restaurants.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Redirecting to restaurant onboarding..." />
      </div>
    );
  }

  return <>{children}</>;
}
