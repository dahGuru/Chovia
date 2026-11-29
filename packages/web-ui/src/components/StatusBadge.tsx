import { cn } from "../tokens.js";

export type BadgeTone = "green" | "emerald" | "gold" | "amber" | "red" | "blue" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  green: "bg-[#235347]/10 text-[#235347] border-[#235347]/20",
  emerald: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  gold: "bg-[#D4AF37]/15 text-[#7F6109] border-[#D4AF37]/35",
  amber: "bg-amber-50 text-amber-800 border-amber-200/80",
  red: "bg-red-50 text-red-700 border-red-200/80",
  blue: "bg-sky-50 text-sky-800 border-sky-200/80",
  slate: "bg-slate-100/90 text-slate-700 border-slate-200/80",
};

const DOT_CLASSES: Record<BadgeTone, string> = {
  green: "bg-[#235347]",
  emerald: "bg-emerald-500",
  gold: "bg-[#C29B24]",
  amber: "bg-amber-500",
  red: "bg-red-500",
  blue: "bg-sky-500",
  slate: "bg-slate-400",
};

const STATUS_MAP: Record<string, { label: string; tone: BadgeTone }> = {
  // Orders
  PENDING_PAYMENT: { label: "Awaiting Payment", tone: "slate" },
  PENDING: { label: "Pending", tone: "amber" },
  CONFIRMED: { label: "New Order", tone: "blue" },
  PREPARING: { label: "Preparing", tone: "gold" },
  READY: { label: "Ready for Pickup", tone: "green" },
  ASSIGNED: { label: "Rider Assigned", tone: "blue" },
  OUT_FOR_DELIVERY: { label: "Out for Delivery", tone: "blue" },
  DELIVERED: { label: "Delivered", tone: "emerald" },
  REJECTED: { label: "Rejected", tone: "red" },
  CANCELLED: { label: "Cancelled", tone: "red" },

  // Restaurant / User / Rider / Config
  ACTIVE: { label: "Active", tone: "emerald" },
  INACTIVE: { label: "Inactive", tone: "slate" },
  PENDING_APPROVAL: { label: "Pending Approval", tone: "amber" },
  SUSPENDED: { label: "Suspended", tone: "red" },
  DEACTIVATED: { label: "Deactivated", tone: "slate" },

  // Availability
  OPEN: { label: "Open", tone: "emerald" },
  CLOSED: { label: "Closed", tone: "slate" },
  AVAILABLE: { label: "Available", tone: "emerald" },
  UNAVAILABLE: { label: "Sold Out", tone: "red" },

  // KYC
  NOT_SUBMITTED: { label: "Not Submitted", tone: "slate" },
  UNDER_REVIEW: { label: "Under Review", tone: "amber" },
  APPROVED: { label: "Approved", tone: "emerald" },

  // Payments & Refunds
  SUCCESS: { label: "Paid", tone: "emerald" },
  FAILED: { label: "Failed", tone: "red" },
  ABANDONED: { label: "Abandoned", tone: "slate" },
  REFUND_PENDING: { label: "Refund Pending", tone: "amber" },
  PROCESSING: { label: "Processing", tone: "blue" },
  REFUNDED: { label: "Refunded", tone: "emerald" },
};

export interface StatusBadgeProps {
  status: string;
  label?: string | undefined;
  tone?: BadgeTone | undefined;
  showDot?: boolean | undefined;
  className?: string | undefined;
}

export function StatusBadge({
  status,
  label,
  tone,
  showDot = true,
  className,
}: StatusBadgeProps) {
  const mapped = STATUS_MAP[status];
  const resolvedTone = tone ?? mapped?.tone ?? "slate";
  const resolvedLabel = label ?? mapped?.label ?? status.replaceAll("_", " ");

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-5 whitespace-nowrap",
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {showDot && <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", DOT_CLASSES[resolvedTone])} aria-hidden="true" />}
      {resolvedLabel}
    </span>
  );
}
