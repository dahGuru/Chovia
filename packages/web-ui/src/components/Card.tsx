import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../tokens.js";

export function Card({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#E2EBE6] bg-white shadow-[0_1px_2px_rgba(13,38,33,0.04),0_4px_12px_rgba(13,38,33,0.03)]",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start justify-between gap-3 border-b border-[#E2EBE6]/80 px-5 py-4",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...rest }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2 className={cn("text-[15px] font-bold tracking-tight text-[#0D2621]", className)} {...rest}>
      {children}
    </h2>
  );
}

export function CardDescription({ className, children, ...rest }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("mt-0.5 text-xs leading-relaxed text-[#64786E]", className)} {...rest}>
      {children}
    </p>
  );
}

export function CardContent({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-5", className)} {...rest}>
      {children}
    </div>
  );
}

export interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string | undefined;
  icon?: ReactNode | undefined;
  accent?: "green" | "gold" | "warning" | "error" | "neutral" | undefined;
  delta?: string | undefined;
  className?: string | undefined;
}

const ACCENT_BG: Record<NonNullable<StatCardProps["accent"]>, string> = {
  green: "bg-[#235347]/10 text-[#235347] ring-1 ring-[#235347]/10",
  gold: "bg-[#D4AF37]/15 text-[#947412] ring-1 ring-[#D4AF37]/20",
  warning: "bg-amber-50 text-amber-700 ring-1 ring-amber-200/70",
  error: "bg-red-50 text-red-600 ring-1 ring-red-200/70",
  neutral: "bg-[#F5F7F6] text-[#52665F] ring-1 ring-[#E2EBE6]",
};

const ACCENT_TOP_BAR: Record<NonNullable<StatCardProps["accent"]>, string> = {
  green: "bg-[#235347]",
  gold: "bg-[#D4AF37]",
  warning: "bg-amber-500",
  error: "bg-red-500",
  neutral: "bg-[#94A89E]",
};

export function StatCard({
  label,
  value,
  hint,
  icon,
  accent = "green",
  delta,
  className,
}: StatCardProps) {
  return (
    <Card className={cn("relative overflow-hidden p-5 transition-shadow hover:shadow-[0_4px_16px_rgba(13,38,33,0.06)]", className)}>
      <div className={cn("absolute inset-x-0 top-0 h-[3px]", ACCENT_TOP_BAR[accent])} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-xs font-semibold tracking-wide text-[#52665F]">{label}</p>
            {delta && (
              <span className="inline-flex items-center rounded-full bg-[#235347]/10 px-2 py-0.5 text-[10px] font-bold text-[#235347]">
                {delta}
              </span>
            )}
          </div>
          <p className="chovia-tabular mt-2.5 truncate text-2xl font-extrabold tracking-tight text-[#0D2621]">
            {value}
          </p>
          {hint && <p className="mt-1.5 text-xs leading-snug text-[#64786E]">{hint}</p>}
        </div>
        {icon && (
          <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", ACCENT_BG[accent])}>
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
}

export interface KeyValueItem {
  label: string;
  value: ReactNode;
  mono?: boolean | undefined;
}

export function KeyValueList({ items, className }: { items: KeyValueItem[]; className?: string | undefined }) {
  return (
    <dl className={cn("divide-y divide-[#E2EBE6]/70 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 px-4", className)}>
      {items.map((item) => (
        <div key={item.label} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
          <dt className="text-xs font-medium text-[#64786E]">{item.label}</dt>
          <dd
            className={cn(
              "font-semibold text-[#0D2621] text-right",
              item.mono && "font-mono text-xs chovia-tabular"
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
