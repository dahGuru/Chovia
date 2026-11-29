"use client";

import { useRouter } from "next/navigation";
import {
  AlertIcon,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  KeyValueList,
  LoadingSpinner,
  PageHeader,
  StatusBadge,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { useAdminAuthStore } from "../../store/useAuthStore";
import { useAdminPricingConfigs } from "../../hooks/useAdminQueries";

export default function AdminSettingsPage() {
  const router = useRouter();
  const user = useAdminAuthStore((s) => s.user);
  const logout = useAdminAuthStore((s) => s.logout);
  const { data: pricing, isLoading, isError, error, refetch } = useAdminPricingConfigs();

  return (
    <AdminShell>
      <PageHeader
        title="Administrative Settings & Pricing"
        description="Review your authenticated administrator profile and inspect read-only platform pricing rules."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Settings & Pricing" }]}
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Administrator Session</CardTitle>
              <CardDescription>
                Protected by HttpOnly BFF cookie (chovia_admin_rt), CSRF checks, and live DB guard.
              </CardDescription>
            </div>
            {user && <StatusBadge status={user.status} />}
          </CardHeader>
          <CardContent className="space-y-4">
            <KeyValueList
              items={[
                {
                  label: "Name",
                  value: user ? `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email : "—",
                },
                { label: "Email", value: user?.email ?? "—" },
                { label: "Role", value: <span className="text-[#235347]">{user?.role ?? "—"}</span> },
              ]}
            />
            <div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void logout().then(() => router.replace("/login"))}
              >
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Pricing & Commission Configuration (Read-Only)</CardTitle>
              <CardDescription>
                Editing is disabled pending final pricing and Order.platformFee schema approval.
              </CardDescription>
            </div>
            <StatusBadge status="INACTIVE" label="Read-Only" tone="amber" />
          </CardHeader>
          <CardContent className="space-y-5">
            {isLoading ? (
              <LoadingSpinner label="Loading pricing configuration..." className="py-8" />
            ) : isError ? (
              <ErrorState
                title="Could not load pricing configuration"
                message={normalizeApiError(error).message}
                onRetry={() => void refetch()}
              />
            ) : pricing ? (
              <>
                <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-[#0D2621]">
                  <AlertIcon size={18} className="mt-0.5 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold">Configuration Editing Locked</p>
                    <p className="mt-0.5 leading-relaxed text-[#52665F]">{pricing.lockNotice}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <p className="font-medium text-[#64786E]">
                      Base Delivery Fee (≤ {pricing.activeFormula.baseDeliveryRadiusKm} km)
                    </p>
                    <p className="chovia-tabular mt-1.5 text-lg font-extrabold text-[#0D2621]">
                      {formatNairaFromMinor(pricing.activeFormula.baseDeliveryFeeMinor)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <p className="font-medium text-[#64786E]">Per-km Delivery Increment</p>
                    <p className="chovia-tabular mt-1.5 text-lg font-extrabold text-[#0D2621]">
                      {formatNairaFromMinor(pricing.activeFormula.perKmDeliveryFeeMinor)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <p className="font-medium text-[#64786E]">Customer Platform Fee</p>
                    <p className="chovia-tabular mt-1.5 text-lg font-extrabold text-[#0D2621]">
                      {pricing.activeFormula.platformFeeEnabled
                        ? `${pricing.activeFormula.platformFeePercent}% (min ${formatNairaFromMinor(pricing.activeFormula.platformFeeMinimumMinor)})`
                        : "Disabled (₦0.00)"}
                    </p>
                    {!pricing.activeFormula.platformFeeEnabled && (
                      <p className="mt-1 text-[11px] text-[#64786E]">
                        3% rule retained (min {formatNairaFromMinor(pricing.activeFormula.platformFeeMinimumMinor)})
                      </p>
                    )}
                  </div>
                  <div className="rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <p className="font-medium text-[#64786E]">Commissions (Active Formula)</p>
                    <p className="chovia-tabular mt-1.5 text-lg font-extrabold text-[#0D2621]">
                      {pricing.activeFormula.restaurantCommissionPercent}% Rest •{" "}
                      {pricing.activeFormula.deliveryCommissionPercent}% Delivery
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
                  <div className="space-y-2.5 rounded-xl border border-[#E2EBE6] p-4">
                    <h4 className="font-bold text-[#0D2621]">Database CommissionConfig Rows</h4>
                    {pricing.commissions.length === 0 ? (
                      <p className="text-[#64786E]">No CommissionConfig rows found.</p>
                    ) : (
                      pricing.commissions.map((c) => (
                        <div key={c.id} className="flex items-center justify-between border-t border-[#E2EBE6] pt-2.5">
                          <span>
                            <strong>{c.type}</strong> — {c.amount} (since {formatDateTime(c.effectiveFrom)})
                          </span>
                          <StatusBadge status={c.status} />
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2.5 rounded-xl border border-[#E2EBE6] p-4">
                    <h4 className="font-bold text-[#0D2621]">Database DeliveryPricingConfig Rows</h4>
                    {pricing.deliveryPricing.length === 0 ? (
                      <p className="text-[#64786E]">No DeliveryPricingConfig rows found.</p>
                    ) : (
                      pricing.deliveryPricing.map((d) => (
                        <div key={d.id} className="flex items-center justify-between border-t border-[#E2EBE6] pt-2.5">
                          <span>
                            <strong>{d.name}</strong> — Base {formatNairaFromMinor(d.baseFeeMinor)} +{" "}
                            {formatNairaFromMinor(d.perKmFeeMinor)}/km
                          </span>
                          <StatusBadge status={d.status} />
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
