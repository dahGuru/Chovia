"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AppShell,
  BellIcon,
  Button,
  DashboardIcon,
  MenuIcon,
  OrdersIcon,
  PlusIcon,
  Select,
  SettingsIcon,
  StatusBadge,
  StoreIcon,
  UsersIcon,
  WalletIcon,
  cn,
  type NavItem,
} from "@chovia/web-ui";
import { useAuthStore } from "../store/useAuthStore";
import { useRestaurantStore } from "../store/useRestaurantStore";
import {
  useActiveRestaurant,
  useNotifications,
  useRestaurantMetrics,
} from "../hooks/useRestaurantQueries";
import { RestaurantGuard } from "./RestaurantGuard";

export function RestaurantShell({
  children,
  requireRestaurant = true,
}: {
  children: ReactNode;
  requireRestaurant?: boolean;
}) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setActiveRestaurantId = useRestaurantStore((s) => s.setActiveRestaurantId);

  const { restaurants, activeRestaurant } = useActiveRestaurant();
  const { data: metrics } = useRestaurantMetrics(activeRestaurant?.id);
  const { data: notifications } = useNotifications();

  const unreadCount = notifications?.filter((n) => !n.isRead).length ?? 0;
  const activeOrdersBadge =
    (metrics?.countsByStatus.confirmed ?? 0) + (metrics?.countsByStatus.preparing ?? 0);

  const navItems: NavItem[] = [
    { href: "/", label: "Overview", icon: <DashboardIcon size={18} /> },
    {
      href: "/orders",
      label: "Orders",
      icon: <OrdersIcon size={18} />,
      ...(activeOrdersBadge > 0 ? { badge: activeOrdersBadge } : {}),
    },
    { href: "/menu", label: "Menu", icon: <MenuIcon size={18} /> },
    { href: "/reviews", label: "Reviews", icon: <DashboardIcon size={18} /> },
    { href: "/profile", label: "Store & Hours", icon: <StoreIcon size={18} /> },
    { href: "/staff", label: "Staff", icon: <UsersIcon size={18} /> },
    { href: "/financials", label: "Financials", icon: <WalletIcon size={18} /> },
    {
      href: "/notifications",
      label: "Notifications",
      icon: <BellIcon size={18} />,
      ...(unreadCount > 0 ? { badge: unreadCount } : {}),
    },
    { href: "/settings", label: "Settings", icon: <SettingsIcon size={18} /> },
  ];

  const userDisplayName =
    user ? `${user.firstName} ${user.lastName}`.trim() || user.email : "Partner";

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <RestaurantGuard requireRestaurant={requireRestaurant}>
      <AppShell
        portalLabel="Restaurant Portal"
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
        userRoleLabel="Restaurant Partner"
        onLogout={handleLogout}
        unreadNotificationsCount={unreadCount}
        onNotificationsClick={() => router.push("/notifications")}
        headerSlot={
          activeRestaurant ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {restaurants.length > 1 ? (
                <Select
                  aria-label="Switch active restaurant"
                  value={activeRestaurant.id}
                  onChange={(e) => setActiveRestaurantId(e.target.value)}
                  options={restaurants.map((r) => ({ label: r.name, value: r.id }))}
                  className="h-9 w-48 py-1 text-xs font-semibold"
                />
              ) : (
                <div className="flex items-center gap-2">
                  {activeRestaurant.logoUrl ? (
                    <img
                      src={activeRestaurant.logoUrl}
                      alt={activeRestaurant.name}
                      className="h-7 w-7 rounded-lg border border-[#E2EBE6] object-cover"
                    />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#235347]/10 text-[#235347]">
                      <StoreIcon size={14} />
                    </span>
                  )}
                  <span className="truncate text-sm font-bold text-[#0D2621]">{activeRestaurant.name}</span>
                </div>
              )}
              <div className="hidden items-center gap-2 sm:flex">
                <StatusBadge status={activeRestaurant.status} />
                <StatusBadge status={activeRestaurant.availability} />
              </div>
              <Link href="/onboarding" className="hidden md:inline-flex">
                <Button variant="outline" size="sm" leftIcon={<PlusIcon size={14} />}>
                  New Store
                </Button>
              </Link>
            </div>
          ) : (
            <span className="text-sm font-semibold text-[#52665F]">Restaurant Onboarding</span>
          )
        }
      >
        {children}
      </AppShell>
    </RestaurantGuard>
  );
}
