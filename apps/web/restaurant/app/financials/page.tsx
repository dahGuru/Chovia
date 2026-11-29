"use client";

import { useState } from "react";
import {
  AlertIcon,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  ErrorState,
  LoadingSpinner,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  TableSkeleton,
  WalletIcon,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  type TableColumn,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useRestaurantMetrics,
  useRestaurantOrders,
} from "../../hooks/useRestaurantQueries";
import type { OrderDto } from "../../types/restaurant-portal";

export default function FinancialsPage() {
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";
  const [page, setPage] = useState(1);

  const {
    data: metrics,
    isLoading: metricsLoading,
    isError: metricsError,
    error: metricsErrObj,
    refetch: refetchMetrics,
  } = useRestaurantMetrics(restaurantId);

  const { data: deliveredOrders, isLoading: ordersLoading } = useRestaurantOrders(
    {
      restaurantId,
      status: "DELIVERED",
      page,
      limit: 15,
    },
    Boolean(restaurantId)
  );

  const columns: TableColumn<OrderDto>[] = [
    {
      key: "order",
      header: "Order",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">#{row.orderNumber}</p>
          <p className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</p>
        </div>
      ),
    },
    {
      key: "payment",
      header: "Payment",
      render: (row) => <StatusBadge status={row.paymentStatus ?? "SUCCESS"} />,
    },
    {
      key: "gross",
      header: "Gross Subtotal",
      align: "right",
      render: (row) => <span className="font-semibold text-[#0D2621]">{row.subtotalFormatted}</span>,
    },
    {
      key: "commission",
      header: "Restaurant Commission (15%)",
      align: "right",
      render: (row) => (
        <span className="text-red-600 font-medium">
          -{formatNairaFromMinor(row.restaurantCommissionMinor ?? 0)}
        </span>
      ),
    },
    {
      key: "refunds",
      header: "Refunds",
      align: "right",
      render: (row) => (
        <span className="text-xs text-[#52665F]">
          {formatNairaFromMinor(row.refundedAmountMinor ?? 0)}
        </span>
      ),
    },
    {
      key: "net",
      header: "Estimated Net",
      align: "right",
      render: (row) => {
        const net = Math.max(0, row.subtotalMinor - (row.restaurantCommissionMinor ?? 0));
        return <span className="font-bold text-[#235347]">{formatNairaFromMinor(net)}</span>;
      },
    },
  ];

  return (
    <RestaurantShell>
      <PageHeader
        title="Financial Summary"
        description="Delivered order subtotals, recorded platform commissions, and refund deductions."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Financials" }]}
      />

      {metricsLoading ? (
        <LoadingSpinner label="Calculating store financials..." />
      ) : metricsError ? (
        <ErrorState
          title="Could not load financial summary"
          message={normalizeApiError(metricsErrObj).message}
          onRetry={() => void refetchMetrics()}
        />
      ) : metrics ? (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-4 text-xs text-[#0D2621]">
            <AlertIcon size={18} className="mt-0.5 shrink-0 text-[#9a7b15]" />
            <div>
              <p className="font-bold">Accounting & Settlement Notice</p>
              <p className="mt-0.5 leading-relaxed text-[#52665F]">
                {metrics.financialSummary.disclaimer}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Completed Orders"
              value={metrics.financialSummary.completedOrdersCount}
              hint="Delivered status orders"
              icon={<WalletIcon size={20} />}
              accent="neutral"
            />
            <StatCard
              label="Gross Menu Subtotal"
              value={formatNairaFromMinor(metrics.financialSummary.grossSubtotalMinor)}
              hint="Total food/drink sales"
              icon={<WalletIcon size={20} />}
              accent="green"
            />
            <StatCard
              label="Restaurant Commission (15%)"
              value={formatNairaFromMinor(metrics.financialSummary.totalCommissionMinor)}
              hint="Recorded commission deductions"
              icon={<WalletIcon size={20} />}
              accent="warning"
            />
            <StatCard
              label="Estimated Net (Before Payouts)"
              value={formatNairaFromMinor(metrics.financialSummary.estimatedNetAfterCommissionMinor)}
              hint={`Refunds recorded: ${formatNairaFromMinor(metrics.financialSummary.totalRefundedMinor)}`}
              icon={<WalletIcon size={20} />}
              accent="gold"
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Delivered Orders Financial Breakdown</CardTitle>
                <CardDescription>
                  Server-calculated menu subtotals and recorded commission snapshots per order.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {ordersLoading ? (
                <TableSkeleton rows={5} />
              ) : (
                <div className="space-y-4">
                  <DataTable
                    columns={columns}
                    data={deliveredOrders?.items ?? []}
                    rowKey={(r) => r.id}
                    mobileCardRender={(row) => {
                      const net = Math.max(0, row.subtotalMinor - (row.restaurantCommissionMinor ?? 0));
                      return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="chovia-tabular text-sm font-bold text-[#0D2621]">#{row.orderNumber}</p>
                              <p className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</p>
                            </div>
                            <StatusBadge status={row.paymentStatus ?? "SUCCESS"} />
                          </div>
                          <div className="flex items-center justify-between border-t border-[#E2EBE6] pt-2 text-xs">
                            <span className="text-[#52665F]">Subtotal: {row.subtotalFormatted}</span>
                            <span className="chovia-tabular font-bold text-[#235347]">Net: {formatNairaFromMinor(net)}</span>
                          </div>
                        </div>
                      );
                    }}
                    emptyTitle="No delivered orders yet"
                    emptyDescription="Completed delivered orders will appear in this financial ledger."
                  />
                  {deliveredOrders && (
                    <Pagination
                      page={deliveredOrders.page}
                      limit={deliveredOrders.limit}
                      totalPages={deliveredOrders.totalPages}
                      total={deliveredOrders.total}
                      onPageChange={setPage}
                    />
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </RestaurantShell>
  );
}
