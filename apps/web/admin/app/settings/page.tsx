"use client";

import { useState } from "react";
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
  FormField,
  Input,
  KeyValueList,
  LoadingSpinner,
  Modal,
  PageHeader,
  StatusBadge,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { useAdminAuthStore } from "../../store/useAuthStore";
import {
  useAdminPricingConfigs,
  useAdminRestaurants,
  useUpdateDefaultCommissionRate,
  useUpdateRestaurantCommissionRate,
} from "../../hooks/useAdminQueries";

export default function AdminSettingsPage() {
  const router = useRouter();
  const toast = useToast();
  const user = useAdminAuthStore((s) => s.user);
  const logout = useAdminAuthStore((s) => s.logout);
  const { data: pricing, isLoading, isError, error, refetch } = useAdminPricingConfigs();
  const restaurantsQuery = useAdminRestaurants({ page: 1, limit: 100 });
  const updateDefaultRate = useUpdateDefaultCommissionRate();
  const updateRestaurantRate = useUpdateRestaurantCommissionRate();

  const [defaultRatePercent, setDefaultRatePercent] = useState("15");
  const [selectedRestaurantId, setSelectedRestaurantId] = useState("");
  const [restaurantRatePercent, setRestaurantRatePercent] = useState("15");
  const [confirmOpen, setConfirmOpen] = useState<null | {
    mode: "DEFAULT" | "RESTAURANT";
    rateBps: number;
    restaurantId?: string;
    restaurantName?: string;
  }>(null);

  const parsePercentToBps = (value: string): number | null => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
    return Math.round(parsed * 100);
  };

  const handleConfirmCommissionUpdate = async () => {
    if (!confirmOpen) return;
    const idempotencyKey = `admin-comm-${confirmOpen.mode.toLowerCase()}-${Date.now()}`;
    try {
      if (confirmOpen.mode === "DEFAULT") {
        await updateDefaultRate.mutateAsync({ rateBps: confirmOpen.rateBps, idempotencyKey });
        toast.success(
          "Default commission updated",
          `New default rate: ${(confirmOpen.rateBps / 100).toFixed(2)}% for future orders.`,
        );
      } else if (confirmOpen.restaurantId) {
        await updateRestaurantRate.mutateAsync({
          restaurantId: confirmOpen.restaurantId,
          rateBps: confirmOpen.rateBps,
          idempotencyKey,
        });
        toast.success(
          "Restaurant agreement updated",
          `${confirmOpen.restaurantName ?? confirmOpen.restaurantId} set to ${(confirmOpen.rateBps / 100).toFixed(2)}%.`,
        );
      }
      setConfirmOpen(null);
    } catch (err) {
      toast.error("Commission update failed", normalizeApiError(err).message);
    }
  };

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
              <CardTitle>Commission & Pricing Governance</CardTitle>
              <CardDescription>
                Restaurant commission rates are versioned and apply only to future orders. Historical order snapshots remain immutable.
              </CardDescription>
            </div>
            <StatusBadge status="ACTIVE" label="Versioned & Audited" tone="green" />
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
                      <p className="text-[#64786E]">No CommissionConfig rows found (15% initial default active).</p>
                    ) : (
                      pricing.commissions.map((c) => (
                        <div key={c.id} className="flex items-center justify-between border-t border-[#E2EBE6] pt-2.5">
                          <span>
                            <strong>{c.type}</strong>
                            {c.restaurantId ? ` (${c.restaurantId.slice(0, 8)}…)` : " (Platform Default)"} —{" "}
                            {c.rateBps !== null && c.rateBps !== undefined
                              ? `${(c.rateBps / 100).toFixed(2)}%`
                              : `${c.amount}%`}{" "}
                            (since {formatDateTime(c.effectiveFrom)})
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
                <div className="grid grid-cols-1 gap-4 border-t border-[#E2EBE6] pt-5 md:grid-cols-2">
                  <div className="space-y-3 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <h4 className="text-sm font-bold text-[#0D2621]">Update Default Restaurant Commission</h4>
                    <FormField label="Default Rate (%)" hint="0% to 100% (e.g. 15 for 15%).">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={defaultRatePercent}
                        onChange={(e) => setDefaultRatePercent(e.target.value)}
                      />
                    </FormField>
                    <Button
                      size="sm"
                      onClick={() => {
                        const rateBps = parsePercentToBps(defaultRatePercent);
                        if (rateBps === null) {
                          toast.error("Invalid rate", "Enter a percentage between 0 and 100.");
                          return;
                        }
                        setConfirmOpen({ mode: "DEFAULT", rateBps });
                      }}
                    >
                      Version Default Rate
                    </Button>
                  </div>

                  <div className="space-y-3 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-4">
                    <h4 className="text-sm font-bold text-[#0D2621]">Restaurant-Specific Commission Agreement</h4>
                    <FormField label="Restaurant">
                      <select
                        className="w-full rounded-xl border border-[#D4E0DA] bg-white px-3 py-2 text-xs text-[#0D2621]"
                        value={selectedRestaurantId}
                        onChange={(e) => setSelectedRestaurantId(e.target.value)}
                      >
                        <option value="">Select restaurant...</option>
                        {(restaurantsQuery.data?.items ?? []).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Agreement Rate (%)" hint="Overrides the platform default for future orders.">
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={restaurantRatePercent}
                        onChange={(e) => setRestaurantRatePercent(e.target.value)}
                      />
                    </FormField>
                    <Button
                      size="sm"
                      disabled={!selectedRestaurantId}
                      onClick={() => {
                        const rateBps = parsePercentToBps(restaurantRatePercent);
                        if (rateBps === null || !selectedRestaurantId) {
                          toast.error("Invalid input", "Select a restaurant and enter a valid percentage.");
                          return;
                        }
                        const match = restaurantsQuery.data?.items.find((r) => r.id === selectedRestaurantId);
                        setConfirmOpen({
                          mode: "RESTAURANT",
                          rateBps,
                          restaurantId: selectedRestaurantId,
                          ...(match?.name ? { restaurantName: match.name } : {}),
                        });
                      }}
                    >
                      Save Restaurant Agreement
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={Boolean(confirmOpen)}
        onClose={() => setConfirmOpen(null)}
        title="Confirm Commission Rate Version"
        description="This change is audited and applies only to orders created after confirmation."
      >
        <div className="space-y-4 text-xs text-[#0D2621]">
          <p>
            Target:{" "}
            <strong>
              {confirmOpen?.mode === "DEFAULT"
                ? "Platform Default Restaurant Commission"
                : confirmOpen?.restaurantName ?? confirmOpen?.restaurantId}
            </strong>
          </p>
          <p>
            New Rate:{" "}
            <strong>{confirmOpen ? `${(confirmOpen.rateBps / 100).toFixed(2)}%` : ""}</strong>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={updateDefaultRate.isPending || updateRestaurantRate.isPending}
              onClick={() => void handleConfirmCommissionUpdate()}
            >
              Confirm & Save
            </Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}
