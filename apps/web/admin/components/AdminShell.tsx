"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AppShell,
  DashboardIcon,
  OrdersIcon,
  RiderIcon,
  SettingsIcon,
  ShieldIcon,
  StatusBadge,
  StoreIcon,
  TagIcon,
  UsersIcon,
  WalletIcon,
  cn,
  type NavItem,
} from "@chovia/web-ui";
import { useAdminAuthStore } from "../store/useAuthStore";
import { useAdminOverview } from "../hooks/useAdminQueries";
import { AdminGuard } from "./AdminGuard";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const user = useAdminAuthStore((s) => s.user);
  const logout = useAdminAuthStore((s) => s.logout);
  const { data: overview } = useAdminOverview();

  const pendingRestaurants = overview?.metrics.restaurants.pendingApproval ?? 0;
  const pendingKyc = overview?.riders.pendingKyc ?? 0;

  const navItems: NavItem[] = [
    { href: "/", label: "Overview", icon: <DashboardIcon size={18} /> },
    {
      href: "/restaurants",
      label: "Restaurants",
      icon: <StoreIcon size={18} />,
      ...(pendingRestaurants > 0 ? { badge: pendingRestaurants } : {}),
    },
    {
      href: "/riders",
      label: "Riders & KYC",
      icon: <RiderIcon size={18} />,
      ...(pendingKyc > 0 ? { badge: pendingKyc } : {}),
    },
    { href: "/customers", label: "Customers", icon: <UsersIcon size={18} /> },
    { href: "/taxonomy", label: "Cuisines & Categories", icon: <TagIcon size={18} /> },
    { href: "/orders", label: "Orders", icon: <OrdersIcon size={18} /> },
    { href: "/reviews", label: "Reviews", icon: <ShieldIcon size={18} /> },
    { href: "/payments", label: "Payments & Refunds", icon: <WalletIcon size={18} /> },
    { href: "/identity-requests", label: "Identity Changes", icon: <ShieldIcon size={18} /> },
    { href: "/audit-logs", label: "Audit Logs", icon: <ShieldIcon size={18} /> },
    { href: "/settings", label: "Settings & Pricing", icon: <SettingsIcon size={18} /> },
  ];

  const userDisplayName =
    user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : "Admin";

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <AdminGuard>
      <AppShell
        portalLabel="Admin Operations"
        navItems={navItems}
        activePath={pathname}
        renderNavLink={(item, isActive, onNavigate) => (
          <Link
            key={item.href}
            href={item.href}
            {...(onNavigate ? { onClick: onNavigate } : {})}
            className={cn(
              "group relative flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all",
              isActive
                ? "bg-[#235347] text-white shadow-[0_2px_8px_rgba(0,0,0,0.22)]"
                : "text-[#BFD6CE] hover:bg-white/8 hover:text-white"
            )}
          >
            {isActive && (
              <span
                className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#D4AF37]"
                aria-hidden="true"
              />
            )}
            <span className="flex min-w-0 items-center gap-2.5 pl-0.5">
              <span className={cn("shrink-0", isActive ? "text-[#E8CF74]" : "text-[#8EB0A4] group-hover:text-white")}>
                {item.icon}
              </span>
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge !== undefined && (
              <span
                className={cn(
                  "chovia-tabular rounded-full px-2 py-0.5 text-[11px] font-bold leading-none",
                  isActive ? "bg-[#D4AF37] text-[#0D2621]" : "bg-[#D4AF37]/20 text-[#E8CF74]"
                )}
              >
                {item.badge}
              </span>
            )}
          </Link>
        )}
        userDisplayName={userDisplayName}
        userEmail={user?.email ?? ""}
        userRoleLabel="Platform Administrator"
        onLogout={handleLogout}
        headerSlot={
          <div className="flex flex-nowrap items-center gap-2">
            <span className="hidden text-sm font-bold text-[#0D2621] sm:inline">
              CHOVIA Operations Console
            </span>
            <span className="text-xs font-bold text-[#0D2621] sm:hidden">Operations</span>
            {user && <StatusBadge status={user.status} />}
          </div>
        }
      >
        {children}
      </AppShell>
    </AdminGuard>
  );
}
