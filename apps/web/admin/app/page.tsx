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
  ArrowUpRightIcon,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ChartCard,
  DashboardSkeleton,
  ErrorState,
  KeyValueList,
  OrdersIcon,
  PageHeader,
  RiderIcon,
  StatCard,
  StoreIcon,
  UsersIcon,
  WalletIcon,
  formatNairaFromMinor,
  normalizeApiError,
} from "@chovia/web-ui";
import { AdminShell } from "../components/AdminShell";
import { useAdminOverview } from "../hooks/useAdminQueries";

export default function AdminOverviewPage() {
  const { data: overview, isLoading, isError, error, refetch } = useAdminOverview();

  const chartData = (overview?.dailyTrend ?? []).map((item) => ({
    date: item.date.slice(5),
    ordersCount: item.ordersCount,
    gmvNaira: Math.round(item.gmvMinor / 100),
  }));

  return (
    <AdminShell>
      <PageHeader
        title="Platform Operations Overview"
        description="Real-time CHOVIA marketplace volume, onboarding review queues, riders, and refund settlements."
      />

      {isLoading ? (
        <DashboardSkeleton />
      ) : isError ? (
        <ErrorState
          title="Could not load platform metrics"
          message={normalizeApiError(error).message}
          onRetry={() => void refetch()}
        />
      ) : overview ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Delivered GMV"
              value={overview.metrics.orders.gmvFormatted}
              hint={`${overview.metrics.orders.delivered} delivered / ${overview.metrics.orders.total} total orders`}
              icon={<WalletIcon size={20} />}
              accent="gold"
            />
            <StatCard
              label="Restaurants"
              value={overview.metrics.restaurants.active}
              hint={`${overview.metrics.restaurants.pendingApproval} pending approval (${overview.metrics.restaurants.total} total)`}
              icon={<StoreIcon size={20} />}
              accent={overview.metrics.restaurants.pendingApproval > 0 ? "warning" : "green"}
            />
            <StatCard
              label="Riders & KYC"
              value={overview.riders.active}
              hint={`${overview.riders.online} online now • ${overview.riders.pendingKyc} KYC pending`}
              icon={<RiderIcon size={20} />}
              accent={overview.riders.pendingKyc > 0 ? "warning" : "green"}
            />
            <StatCard
              label="Platform Users"
              value={overview.metrics.users.total}
              hint={`${overview.metrics.users.customers} customers • ${overview.metrics.users.restaurantStaff} staff`}
              icon={<UsersIcon size={20} />}
              accent="neutral"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ChartCard
                title="7-Day Marketplace GMV"
                description="Daily gross order volume (NGN) excluding cancelled, rejected, and unpaid orders"
                empty={chartData.every((d) => d.ordersCount === 0)}
                emptyTitle="No marketplace orders in the last 7 days"
                emptyDescription="Daily volume bars will populate automatically once orders are placed."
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
                          name === "gmvNaira"
                            ? formatNairaFromMinor(Number(value ?? 0) * 100)
                            : String(value ?? 0),
                          name === "gmvNaira" ? "GMV" : "Orders",
                        ]}
                      />
                      <Bar dataKey="gmvNaira" fill="#235347" radius={[8, 8, 0, 0]} maxBarSize={44} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartCard>
            </div>

            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Verification Queues</CardTitle>
                    <CardDescription>Items awaiting operations review</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-3.5 transition-colors hover:border-[#C8D6CE]">
                    <div>
                      <p className="font-bold text-[#0D2621]">Restaurant Approvals</p>
                      <p className="chovia-tabular text-xs text-[#64786E]">
                        {overview.metrics.restaurants.pendingApproval} waiting review
                      </p>
                    </div>
                    <Link href="/restaurants">
                      <Button size="sm" variant="outline" rightIcon={<ArrowUpRightIcon size={13} />}>
                        Review
                      </Button>
                    </Link>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#E2EBE6] bg-[#F8FAF9]/60 p-3.5 transition-colors hover:border-[#C8D6CE]">
                    <div>
                      <p className="font-bold text-[#0D2621]">Rider KYC Applications</p>
                      <p className="chovia-tabular text-xs text-[#64786E]">
                        {overview.riders.pendingKyc} waiting review
                      </p>
                    </div>
                    <Link href="/riders">
                      <Button size="sm" variant="outline" rightIcon={<ArrowUpRightIcon size={13} />}>
                        Review
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <div>
                    <CardTitle>Orders & Refunds</CardTitle>
                    <CardDescription>Platform settlement & dispute pulse</CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <KeyValueList
                    items={[
                      { label: "Awaiting Payment", value: overview.metrics.orders.pending, mono: true },
                      { label: "Cancelled Orders", value: overview.metrics.orders.cancelled, mono: true },
                      {
                        label: "Pending / Processing Refunds",
                        value: (
                          <span className="text-amber-700">
                            {overview.refunds.pendingOrProcessingCount}
                          </span>
                        ),
                        mono: true,
                      },
                      {
                        label: "Completed Refunds Total",
                        value: <span className="text-[#235347]">{overview.refunds.refundedTotalFormatted}</span>,
                        mono: true,
                      },
                    ]}
                  />
                  <div className="flex gap-2">
                    <Link href="/orders" className="flex-1">
                      <Button size="sm" variant="outline" className="w-full" leftIcon={<OrdersIcon size={14} />}>
                        Orders
                      </Button>
                    </Link>
                    <Link href="/payments" className="flex-1">
                      <Button size="sm" variant="outline" className="w-full" leftIcon={<WalletIcon size={14} />}>
                        Refunds
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
