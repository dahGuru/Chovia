"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../tokens.js";

export interface AvatarProps {
  name: string;
  src?: string | null | undefined;
  size?: "sm" | "md" | "lg" | undefined;
  tone?: "forest" | "gold" | "slate" | undefined;
  className?: string | undefined;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CH";
  if (parts.length === 1) return (parts[0] ?? "C").slice(0, 2).toUpperCase();
  return `${(parts[0] ?? "")[0] ?? ""}${(parts[parts.length - 1] ?? "")[0] ?? ""}`.toUpperCase();
}

const AVATAR_SIZES: Record<NonNullable<AvatarProps["size"]>, string> = {
  sm: "h-7 w-7 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
};

const AVATAR_TONES: Record<NonNullable<AvatarProps["tone"]>, string> = {
  forest: "bg-[#235347] text-white",
  gold: "bg-[#D4AF37] text-[#0D2621]",
  slate: "bg-[#ECF1EE] text-[#0D2621] border border-[#E2EBE6]",
};

export function Avatar({ name, src, size = "md", tone = "forest", className }: AvatarProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn("shrink-0 rounded-full border border-[#E2EBE6] object-cover", AVATAR_SIZES[size], className)}
      />
    );
  }
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight select-none",
        AVATAR_SIZES[size],
        AVATAR_TONES[tone],
        className
      )}
      aria-label={name}
    >
      {getInitials(name)}
    </span>
  );
}

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: ReactNode | undefined;
  onSelect: () => void;
  danger?: boolean | undefined;
  disabled?: boolean | undefined;
}

export interface DropdownMenuProps {
  trigger: ReactNode;
  items: DropdownMenuItem[];
  align?: "left" | "right" | undefined;
  className?: string | undefined;
}

export function DropdownMenu({ trigger, items, align = "right", className }: DropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <div
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex cursor-pointer"
      >
        {trigger}
      </div>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute z-40 mt-2 min-w-48 overflow-hidden rounded-xl border border-[#E2EBE6] bg-white p-1.5 shadow-[0_12px_28px_-4px_rgba(13,38,33,0.14)]",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors disabled:opacity-45 cursor-pointer",
                item.danger
                  ? "text-[#DC2626] hover:bg-red-50"
                  : "text-[#0D2621] hover:bg-[#F5F7F6]"
              )}
            >
              {item.icon && <span className="shrink-0 opacity-80">{item.icon}</span>}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
