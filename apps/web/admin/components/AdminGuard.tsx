"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LoadingSpinner, UnauthorizedState } from "@chovia/web-ui";
import { useAdminAuthStore } from "../store/useAuthStore";

export function AdminGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const user = useAdminAuthStore((s) => s.user);
  const isAuthenticated = useAdminAuthStore((s) => s.isAuthenticated);
  const isHydrated = useAdminAuthStore((s) => s.isHydrated);
  const logout = useAdminAuthStore((s) => s.logout);

  useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isHydrated, isAuthenticated, router]);

  if (!isHydrated || !isAuthenticated || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6]">
        <LoadingSpinner label="Verifying administrator session..." />
      </div>
    );
  }

  if (user.role !== "ADMIN") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7F6] p-4">
        <UnauthorizedState
          title="Administrator access required"
          description="This operations portal is restricted to verified CHOVIA administrators."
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
          title="Administrator account inactive"
          description={`Your account status is currently ${user.status}. Access to administrative tools has been revoked.`}
          actionLabel="Sign out"
          onAction={() => {
            void logout().then(() => router.replace("/login"));
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
}
