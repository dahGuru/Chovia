"use client";

import type { ReactNode } from "react";
import { cn } from "../tokens.js";
import { Button } from "./Button.js";
import { AlertIcon, RefreshIcon, ShieldIcon } from "./Icons.js";

export function LoadingSpinner({ label = "Loading...", className }: { label?: string | undefined; className?: string | undefined }) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
      <div className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#E2EBE6] border-t-[#235347]" />
      <p className="mt-3 text-sm font-medium text-[#52665F]">{label}</p>
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string | undefined }) {
  return <div className={cn("animate-pulse rounded-xl bg-[#E2EBE6]/65", className)} />;
}

export function TableSkeleton({ rows = 5 }: { rows?: number | undefined }) {
  return (
    <div className="space-y-3 rounded-2xl border border-[#E2EBE6] bg-white p-5 shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
      <SkeletonBlock className="h-9 w-full" />
      {Array.from({ length: rows }).map((_, idx) => (
        <SkeletonBlock key={idx} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="rounded-2xl border border-[#E2EBE6] bg-white p-5">
            <SkeletonBlock className="h-3.5 w-24" />
            <SkeletonBlock className="mt-3 h-7 w-32" />
            <SkeletonBlock className="mt-2.5 h-3 w-40" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#E2EBE6] bg-white p-5 lg:col-span-2">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="mt-4 h-60 w-full" />
        </div>
        <div className="rounded-2xl border border-[#E2EBE6] bg-white p-5">
          <SkeletonBlock className="h-5 w-32" />
          <div className="mt-4 space-y-3">
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
            <SkeletonBlock className="h-14 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
  icon?: ReactNode | undefined;
  className?: string | undefined;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4DFD9] bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(13,38,33,0.02)]",
        className
      )}
    >
      {icon && (
        <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ECF1EE] text-[#235347] ring-1 ring-[#235347]/10">
          {icon}
        </div>
      )}
      <h3 className="text-base font-bold text-[#0D2621]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-[#52665F]">{description}</p>
      {actionLabel && onAction && (
        <Button className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string | undefined;
  message: string;
  onRetry?: (() => void) | undefined;
  className?: string | undefined;
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-red-200/80 bg-red-50/75 px-6 py-10 text-center",
        className
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-100 text-[#DC2626]">
        <AlertIcon size={20} />
      </div>
      <h3 className="mt-3.5 text-base font-bold text-[#0D2621]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#52665F]">{message}</p>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={onRetry}
          leftIcon={<RefreshIcon size={14} />}
        >
          Try again
        </Button>
      )}
    </div>
  );
}

export interface UnauthorizedStateProps {
  title?: string | undefined;
  description?: string | undefined;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
}

export function UnauthorizedState({
  title = "Access denied",
  description = "Your account does not have permission to view this workspace.",
  actionLabel,
  onAction,
}: UnauthorizedStateProps) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center justify-center rounded-2xl border border-[#E2EBE6] bg-white px-6 py-12 text-center shadow-[0_4px_16px_rgba(13,38,33,0.06)]">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 ring-1 ring-amber-200">
        <ShieldIcon size={22} />
      </div>
      <h2 className="mt-4 text-lg font-bold text-[#0D2621]">{title}</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[#52665F]">{description}</p>
      {actionLabel && onAction && (
        <Button className="mt-5" variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
