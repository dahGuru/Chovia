"use client";

import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertIcon,
  ArrowUpRightIcon,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartCard,
  ClockIcon,
  DashboardSkeleton,
  EmptyState,
  ErrorState,
  KeyValueList,
  LoadingSpinner,
  OrdersIcon,
  PageHeader,
  StatCard,
  StatusBadge,
  Switch,
  TrendingUpIcon,
  WalletIcon,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
} from "@chovia/web-ui";
import { RestaurantShell } from "../components/RestaurantShell";
import {
  useActiveRestaurant,
  useOrderActions,
  useRestaurantMetrics,
  useRestaurantOrders,
  useUpdateRestaurantAvailability,
} from "../hooks/useRestaurantQueries";

export default function DashboardPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id;

  const {
    data: metrics,
    isLoading: metricsLoading,
    isError: metricsError,
    error: metricsErrObj,
    refetch: refetchMetrics,
  } = useRestaurantMetrics(restaurantId);

  const { data: liveOrdersData, isLoading: ordersLoading } = useRestaurantOrders(
    {
      ...(restaurantId ? { restaurantId } : {}),
      limit: 6,
      page: 1,
    },
    Boolean(restaurantId)
  );

  const updateAvailability = useUpdateRestaurantAvailability(restaurantId ?? "");
  const orderActions = useOrderActions(restaurantId ?? "");

  const isStoreActive = activeRestaurant?.status === "ACTIVE";
  const isOpen = activeRestaurant?.availability === "OPEN";

  const handleToggleAvailability = async (nextOpen: boolean) => {
    if (!restaurantId) return;
    try {
      await updateAvailability.mutateAsync({
        availability: nextOpen ? "OPEN" : "CLOSED",
        manualClosure: !nextOpen,
      });
      toast.success(
        nextOpen ? "Store is now OPEN" : "Store is now CLOSED",
        nextOpen
          ? "Customers can now place orders from your menu."
          : "New customer orders are paused."
      );
    } catch (err) {
      toast.error("Availability update failed", normalizeApiError(err).message);
    }
  };

  const handleAccept = async (orderId: string, orderNumber: string) => {
    try {
      await orderActions.acceptOrder.mutateAsync(orderId);
      toast.success("Order accepted", `Order #${orderNumber} moved to Preparing.`);
    } catch (err) {
      toast.error("Failed to accept order", normalizeApiError(err).message);
    }
  };

  const handleReady = async (orderId: string, orderNumber: string) => {
    try {
      await orderActions.markOrderReady.mutateAsync(orderId);
      toast.success("Order marked ready", `Order #${orderNumber} is ready for rider pickup.`);
    } catch (err) {
      toast.error("Failed to mark order ready", normalizeApiError(err).message);
    }
  };

  const chartData = (metrics?.dailyTrend ?? []).map((item) => ({
    date: item.date.slice(5),
    ordersCount: item.ordersCount,
    revenueNaira: Math.round(item.grossRevenueMinor / 100),
  }));

  return (
    <RestaurantShell>
      <PageHeader
        title={activeRestaurant ? `${activeRestaurant.name}` : "Restaurant Overview"}
        description="Monitor live kitchen orders, store availability, daily menu sales, and 7-day demand."
        meta={
          activeRestaurant && (
            <div className="flex items-center gap-2">
              <StatusBadge status={activeRestaurant.status} />
              <StatusBadge status={activeRestaurant.availability} />
            </div>
          )
        }
        actions={
          activeRestaurant && (
            <div className="flex items-center gap-3 rounded-2xl border border-[#E2EBE6] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(13,38,33,0.03)]">
              <Switch
                checked={isOpen}
                disabled={!isStoreActive || updateAvailability.isPending}
                onCheckedChange={(val) => void handleToggleAvailability(val)}
                label={isOpen ? "Accepting Orders" : "Store Closed"}
                description={isStoreActive ? "Toggle live availability" : "Requires ACTIVE approval"}
              />
            </div>
          )
        }
      />

      {activeRestaurant && activeRestaurant.status !== "ACTIVE" && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 to-amber-50/40 p-4.5 shadow-[0_1px_2px_rgba(13,38,33,0.03)]"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <AlertIcon size={18} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-[#0D2621]">
                  {activeRestaurant.status === "PENDING_APPROVAL"
                    ? "Your restaurant is awaiting CHOVIA approval"
                    : activeRestaurant.status === "REJECTED"
                      ? "Restaurant application needs updates"
                      : "Restaurant is currently suspended"}
                </h2>
                <StatusBadge status={activeRestaurant.status} />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#52665F]">
                {activeRestaurant.status === "REJECTED" && activeRestaurant.rejectionReason
                  ? `Reviewer feedback: ${activeRestaurant.rejectionReason}`
                  : "You can configure your menu, brand media, operating hours, and staff while waiting. Going OPEN will unlock once status is ACTIVE."}
              </p>
            </div>
          </div>
          <Link href="/profile">
            <Button variant="outline" size="sm">
              Review Store Profile
            </Button>
          </Link>
        </div>
      )}

      {metricsLoading ? (
        <DashboardSkeleton />
      ) : metricsError ? (
        <ErrorState
          title="Could not load metrics"
          message={normalizeApiError(metricsErrObj).message}
          onRetry={() => void refetchMetrics()}
        />
      ) : metrics ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="New Orders (CONFIRMED)"
              value={metrics.countsByStatus.confirmed}
              hint="Awaiting kitchen acceptance"
              icon={<OrdersIcon size={20} />}
              accent={metrics.countsByStatus.confirmed > 0 ? "gold" : "green"}
            />
            <StatCard
              label="Kitchen Preparing"
              value={metrics.countsByStatus.preparing}
              hint={`${metrics.countsByStatus.ready} ready for pickup`}
              icon={<ClockIcon size={20} />}
              accent="green"
            />
            <StatCard
              label="Today's Orders"
              value={metrics.todayOrdersCount}
              hint={`${metrics.countsByStatus.delivered} delivered all-time`}
              icon={<TrendingUpIcon size={20} />}
              accent="neutral"
            />
            <StatCard
              label="Today's Gross Menu Sales"
              value={formatNairaFromMinor(metrics.todayGrossRevenueMinor)}
              hint="Excludes cancelled/rejected"
              icon={<WalletIcon size={20} />}
              accent="gold"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ChartCard
                title="7-Day Order & Revenue Trend"
                description="Daily gross menu subtotal (NGN) over the last 7 days"
                empty={chartData.every((d) => d.ordersCount === 0)}
                emptyTitle="No recent order activity"
                emptyDescription="Once paid orders arrive, your 7-day trend will populate automatically."
              >
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2EBE6" vertical={false} />
                      <XAxis dataKey="date" tick={{ fill: "#52665F", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "#52665F", fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip
                        cursor={{ fill: "#F5F7F6" }}
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid #E2EBE6",
                          boxShadow: "0 8px 24px rgba(13,38,33,0.08)",
                          fontSize: "12px",
                        }}
                        formatter={(value, name) => [
                          name === "revenueNaira"
                            ? formatNairaFromMinor(Number(value ?? 0) * 100)
                            : String(value ?? 0),
                          name === "revenueNaira" ? "Gross Sales" : "Orders",
                        ]}
                      />
                      <Bar dataKey="revenueNaira" fill="#235347" radius={[8, 8, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Financial Summary</CardTitle>
                  <CardDescription>Delivered orders snapshot</CardDescription>
                </div>
                <Link href="/financials">
                  <Button variant="ghost" size="sm" rightIcon={<ArrowUpRightIcon size={14} />}>
                    Details
                  </Button>
                </Link>
              </CardHeader>
              <CardContent className="space-y-4">
                <KeyValueList
                  items={[
                    {
                      label: "Completed Orders",
                      value: metrics.financialSummary.completedOrdersCount,
                      mono: true,
                    },
                    {
                      label: "Gross Menu Subtotal",
                      value: formatNairaFromMinor(metrics.financialSummary.grossSubtotalMinor),
                      mono: true,
                    },
                    {
                      label: "Platform Commission (15%)",
                      value: (
                        <span className="text-red-600">
                          -{formatNairaFromMinor(metrics.financialSummary.totalCommissionMinor)}
                        </span>
                      ),
                      mono: true,
                    },
                    {
                      label: "Recorded Refunds",
                      value: formatNairaFromMinor(metrics.financialSummary.totalRefundedMinor),
                      mono: true,
                    },
                  ]}
                />

                <div className="flex items-center justify-between rounded-xl border border-[#235347]/20 bg-[#235347]/6 px-4 py-3">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#235347]">
                    Estimated Net
                  </span>
                  <span className="chovia-tabular text-lg font-extrabold text-[#0D2621]">
                    {formatNairaFromMinor(metrics.financialSummary.estimatedNetAfterCommissionMinor)}
                  </span>
                </div>

                <p className="rounded-xl bg-[#F8FAF9] p-3 text-[11px] leading-relaxed text-[#52665F]">
                  {metrics.financialSummary.disclaimer}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recent Store Orders</CardTitle>
                <CardDescription>Latest incoming and active orders requiring kitchen coordination</CardDescription>
              </div>
              <Link href="/orders">
                <Button variant="outline" size="sm" rightIcon={<ArrowUpRightIcon size={14} />}>
                  Open Order Board
                </Button>
              </Link>
            </CardHeader>
            <CardContent>
              {ordersLoading ? (
                <LoadingSpinner label="Loading recent orders..." className="py-8" />
              ) : !liveOrdersData || liveOrdersData.items.length === 0 ? (
                <EmptyState
                  title="No orders yet"
                  description="New customer orders will appear here as soon as payment is confirmed."
                  className="py-8"
                />
              ) : (
                <div className="divide-y divide-[#E2EBE6]">
                  {liveOrdersData.items.map((ord) => (
                    <div
                      key={ord.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="chovia-tabular text-sm font-bold text-[#0D2621]">#{ord.orderNumber}</span>
                          <StatusBadge status={ord.status} />
                          <span className="text-xs text-[#64786E]">{formatDateTime(ord.createdAt)}</span>
                        </div>
                        <p className="truncate text-xs text-[#52665F]">
                          {ord.customerName ? `${ord.customerName} • ` : ""}
                          {ord.items.map((i) => `${i.quantity}x ${i.itemName}`).join(", ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="chovia-tabular text-sm font-bold text-[#0D2621]">{ord.subtotalFormatted}</span>
                        {ord.status === "CONFIRMED" && (
                          <Button
                            size="sm"
                            loading={orderActions.acceptOrder.isPending}
                            onClick={() => void handleAccept(ord.id, ord.orderNumber)}
                          >
                            Accept
                          </Button>
                        )}
                        {ord.status === "PREPARING" && (
                          <Button
                            size="sm"
                            variant="gold"
                            loading={orderActions.markOrderReady.isPending}
                            onClick={() => void handleReady(ord.id, ord.orderNumber)}
                          >
                            Mark Ready
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </RestaurantShell>
  );
}
