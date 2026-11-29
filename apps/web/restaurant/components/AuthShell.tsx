"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BrandMark, CheckCircleIcon } from "@chovia/web-ui";

export interface AuthShellProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

const PARTNER_HIGHLIGHTS = [
  {
    title: "Live Kitchen Dispatch",
    description: "Accept paid orders, manage prep stages, and signal riders the moment food is ready.",
  },
  {
    title: "Menu & Stock Control",
    description: "Update dish photos, pricing, global taxonomy, and real-time availability in seconds.",
  },
  {
    title: "Clear Payout Tracking",
    description: "Track daily gross sales, commission breakdowns, and completed order settlements.",
  },
] as const;

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-[#F5F7F6] lg:grid lg:grid-cols-12">
      {/* Left Brand Panel (Desktop) */}
      <aside className="relative hidden overflow-hidden bg-[#0D2621] text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between lg:p-12 xl:col-span-5">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#235347]/55 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-[#D4AF37]/12 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <Link href="/login" aria-label="CHOVIA Restaurant Portal" className="inline-block">
            <BrandMark inverted size="lg" portalLabel="Restaurant Partner" />
          </Link>

          <div className="mt-14 max-w-md space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#D4AF37]">
              Kitchen Operations Workspace
            </p>
            <h2 className="text-3xl font-extrabold leading-tight tracking-tight text-white">
              Run your restaurant kitchen with calm, real-time precision.
            </h2>
            <p className="text-sm leading-relaxed text-[#B9CEC7]">
              Built for Nigerian food merchants on CHOVIA to keep menus accurate, prep times tight, and riders dispatched without friction.
            </p>
          </div>

          <ul className="mt-10 space-y-5 max-w-md">
            {PARTNER_HIGHLIGHTS.map((item) => (
              <li key={item.title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#235347] text-[#E8CF74]">
                  <CheckCircleIcon size={15} />
                </span>
                <div>
                  <p className="text-sm font-bold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#A8C0B8]">{item.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6 text-xs text-[#8FA89F]">
          <span>CHOVIA Food Delivery Platform</span>
          <span>Partner Portal</span>
        </div>
      </aside>

      {/* Right Auth Form Column */}
      <main className="flex min-h-screen flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7 lg:px-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex flex-col items-center text-center lg:items-start lg:text-left">
            <Link href="/login" aria-label="CHOVIA Restaurant Portal" className="lg:hidden">
              <BrandMark size="md" portalLabel="Restaurant" />
            </Link>
            <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#0D2621] lg:mt-0 lg:text-[26px]">
              {title}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#52665F]">{subtitle}</p>
          </div>

          <div className="rounded-2xl border border-[#E2EBE6] bg-white p-6 shadow-[0_4px_20px_rgba(13,38,33,0.05)] sm:p-8">
            {children}
          </div>

          {footer && <div className="mt-6 text-center text-sm text-[#52665F]">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
