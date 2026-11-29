"use client";

import { useState, type ReactNode } from "react";
import { cn } from "../tokens.js";
import { BrandMark } from "./BrandMark.js";
import { Avatar } from "./Dropdown.js";
import { BellIcon, CloseIcon, LogOutIcon, MenuBarsIcon } from "./Icons.js";

export interface NavItem {
  id?: string | undefined;
  label: string;
  href: string;
  icon: ReactNode;
  badge?: string | number | undefined;
}

export interface BreadcrumbItem {
  label: string;
  href?: string | undefined;
}

export function Breadcrumbs({
  items,
  renderLink,
}: {
  items: BreadcrumbItem[];
  renderLink?: ((item: BreadcrumbItem) => ReactNode) | undefined;
}) {
  return (
    <nav aria-label="Breadcrumb" className="mb-1.5 flex items-center gap-1.5 text-xs text-[#64786E]">
      {items.map((item, idx) => (
        <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
          {idx > 0 && <span className="text-[#B6C8BE]">/</span>}
          {item.href && renderLink ? (
            renderLink(item)
          ) : item.href ? (
            <a href={item.href} className="font-medium transition-colors hover:text-[#235347]">
              {item.label}
            </a>
          ) : (
            <span className="font-semibold text-[#0D2621]">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  meta,
  className,
}: {
  title: string;
  description?: string | undefined;
  breadcrumbs?: BreadcrumbItem[] | undefined;
  actions?: ReactNode | undefined;
  meta?: ReactNode | undefined;
  className?: string | undefined;
}) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && <Breadcrumbs items={breadcrumbs} />}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0D2621]">{title}</h1>
          {meta}
        </div>
        {description && <p className="mt-1 max-w-2xl text-sm text-[#52665F]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

export interface AppShellProps {
  portalLabel: string;
  navItems: NavItem[];
  activePath: string;
  renderNavLink: (item: NavItem, active: boolean, onClick?: () => void) => ReactNode;
  sidebarTopSlot?: ReactNode | undefined;
  headerSlot?: ReactNode | undefined;
  userDisplayName?: string | undefined;
  userEmail?: string | undefined;
  userRoleLabel?: string | undefined;
  unreadNotificationsCount?: number | undefined;
  onNotificationsClick?: (() => void) | undefined;
  onLogout?: (() => void) | undefined;
  children: ReactNode;
}

export function AppShell({
  portalLabel,
  navItems,
  activePath,
  renderNavLink,
  sidebarTopSlot,
  headerSlot,
  userDisplayName,
  userEmail,
  userRoleLabel,
  unreadNotificationsCount,
  onNotificationsClick,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") return activePath === "/";
    return activePath === href || activePath.startsWith(`${href}/`);
  };

  const displayName = userDisplayName || "CHOVIA User";

  const renderSidebar = (closeOnNav?: () => void) => (
    <div className="flex h-full flex-col bg-[#0D2621] text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex flex-col gap-2">
          <BrandMark inverted size="sm" />
          <span className="inline-flex w-fit items-center rounded-md border border-[#D4AF37]/30 bg-[#D4AF37]/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8CF74]">
            {portalLabel}
          </span>
        </div>
        {closeOnNav && (
          <button
            type="button"
            onClick={closeOnNav}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
          >
            <CloseIcon size={18} />
          </button>
        )}
      </div>

      {sidebarTopSlot && (
        <div className="border-b border-white/10 px-4 py-3.5">{sidebarTopSlot}</div>
      )}

      <nav className="chovia-scrollbar flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
        {navItems.map((item) => renderNavLink(item, isActive(item.href), closeOnNav))}
      </nav>

      <div className="border-t border-white/10 bg-black/20 p-3.5">
        <div className="mb-3 flex items-center gap-2.5 px-1.5">
          <Avatar name={displayName} size="sm" tone="gold" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-white">{displayName}</p>
            <p className="truncate text-[11px] text-white/60">{userEmail || userRoleLabel || ""}</p>
          </div>
        </div>
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <LogOutIcon size={15} />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F7F6] text-[#0D2621]">
      <aside className="hidden w-68 shrink-0 lg:sticky lg:top-0 lg:block lg:h-screen lg:border-r lg:border-[#091c18]">
        {renderSidebar()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0D2621]/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] shadow-2xl">
            {renderSidebar(() => setMobileOpen(false))}
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#E2EBE6] bg-white/92 px-4 py-2.5 backdrop-blur-md lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="shrink-0 rounded-xl border border-[#E2EBE6] bg-white p-2 text-[#0D2621] shadow-xs hover:bg-[#F5F7F6] lg:hidden cursor-pointer"
            >
              <MenuBarsIcon size={18} />
            </button>
            <div className="shrink-0 lg:hidden">
              <BrandMark variant="wordmark" size="sm" />
            </div>
            {headerSlot && <div className="min-w-0 flex-1">{headerSlot}</div>}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {onNotificationsClick && (
              <button
                type="button"
                onClick={onNotificationsClick}
                aria-label="View notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2EBE6] bg-white text-[#52665F] transition-colors hover:bg-[#F5F7F6] hover:text-[#0D2621] cursor-pointer"
              >
                <BellIcon size={17} />
                {(unreadNotificationsCount ?? 0) > 0 && (
                  <span className="chovia-tabular absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D4AF37] px-1 text-[10px] font-bold text-[#0D2621] ring-2 ring-white">
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
