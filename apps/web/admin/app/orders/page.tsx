"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ActivityTimeline,
  Button,
  ConfirmDialog,
  DataTable,
  Drawer,
  ErrorState,
  FilterBar,
  KeyValueList,
  LoadingSpinner,
  PageHeader,
  Pagination,
  RefreshIcon,
  SearchInput,
  Select,
  StatusBadge,
  TableSkeleton,
  Tabs,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import {
  useAdminCancelOrder,
  useAdminOrderDetail,
  useAdminOrders,
} from "../../hooks/useAdminQueries";
import type { AdminOrderDto, PaymentStatus } from "../../types/admin-portal";

function AdminOrdersContent() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("search") ?? "";
  const [statusTab, setStatusTab] = useState("ALL");
  const [paymentFilter, setPaymentFilter] = useState<string>("ALL");
  const [search, setSearch] = useState(initialSearch);
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<AdminOrderDto | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useAdminOrders({
    ...(statusTab !== "ALL" ? { status: statusTab } : {}),
    ...(paymentFilter !== "ALL" ? { paymentStatus: paymentFilter as PaymentStatus } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    page,
    limit: 15,
  });

  const detailQuery = useAdminOrderDetail(selectedOrderId);
  const cancelOrder = useAdminCancelOrder();

  const canAdminCancel = (status: string) =>
    status === "PENDING_PAYMENT" || status === "PENDING" || status === "CONFIRMED";

  const handleConfirmCancel = async (reason?: string) => {
    if (!cancelTarget || !reason) return;
    try {
      await cancelOrder.mutateAsync({ orderId: cancelTarget.id, reason });
      toast.success("Order cancelled", `Order #${cancelTarget.orderNumber} cancelled and audited.`);
      setCancelTarget(null);
    } catch (err) {
      toast.error("Cancellation failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminOrderDto>[] = [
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
      key: "parties",
      header: "Restaurant & Customer",
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0D2621]">{row.restaurantName}</p>
          <p className="text-[#64786E]">{row.customerName || "Customer"}</p>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (row) => <span className="font-bold text-[#0D2621]">{row.totalAmountFormatted}</span>,
    },
    {
      key: "status",
      header: "Order / Payment",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={row.status} />
          {row.paymentStatus && <StatusBadge status={row.paymentStatus} />}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {canAdminCancel(row.status) && (
            <Button size="sm" variant="outline" onClick={() => setCancelTarget(row)}>
              Cancel
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelectedOrderId(row.id)}>
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const orderDetail = detailQuery.data;

  return (
    <AdminShell>
      <PageHeader
        title="Orders Monitor"
        description="Oversee live marketplace orders across all restaurants, riders, and payment states."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Orders" }]}
        actions={
          <Button
            variant="outline"
            size="sm"
            loading={isFetching}
            onClick={() => void refetch()}
            leftIcon={<RefreshIcon size={14} />}
          >
            Refresh
          </Button>
        }
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "ALL", label: "All" },
            { id: "PENDING_PAYMENT", label: "Awaiting Pay" },
            { id: "CONFIRMED", label: "New / Confirmed" },
            { id: "PREPARING", label: "Preparing" },
            { id: "READY", label: "Ready" },
            { id: "ASSIGNED", label: "Assigned" },
            { id: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
            { id: "DELIVERED", label: "Delivered" },
            { id: "CANCELLED", label: "Cancelled" },
            { id: "REJECTED", label: "Rejected" },
          ]}
          activeId={statusTab}
          onChange={(id) => {
            setStatusTab(id);
            setPage(1);
          }}
        />

        <FilterBar>
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search order #, store, or customer..."
            className="w-full sm:w-96"
          />
          <Select
            aria-label="Filter by payment status"
            value={paymentFilter}
            onChange={(e) => {
              setPaymentFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Payment States", value: "ALL" },
              { label: "Paid (SUCCESS)", value: "SUCCESS" },
              { label: "Pending", value: "PENDING" },
              { label: "Failed", value: "FAILED" },
              { label: "Abandoned", value: "ABANDONED" },
            ]}
            className="w-full sm:w-52"
          />
        </FilterBar>

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <ErrorState
            title="Could not load orders"
            message={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={data?.items ?? []}
              rowKey={(r) => r.id}
              onRowClick={(r) => setSelectedOrderId(r.id)}
              mobileCardRender={(row) => (
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="chovia-tabular text-sm font-bold text-[#0D2621]">#{row.orderNumber}</p>
                      <p className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                  <div className="text-xs text-[#52665F]">
                    <p className="font-semibold text-[#0D2621]">{row.restaurantName}</p>
                    <p>{row.customerName || "Customer"}</p>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E2EBE6] pt-2 text-xs">
                    <span className="chovia-tabular font-bold text-[#0D2621]">{row.totalAmountFormatted}</span>
                    <Button size="sm" variant="outline" onClick={() => setSelectedOrderId(row.id)}>
                      Inspect
                    </Button>
                  </div>
                </div>
              )}
              emptyTitle="No orders found"
              emptyDescription="Orders matching the active status and search filters will appear here."
            />
            {data && (
              <Pagination
                page={data.page}
                limit={data.limit}
                totalPages={data.totalPages}
                total={data.total}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>

      <Drawer
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId(null)}
        title={orderDetail ? `Order #${orderDetail.orderNumber}` : "Order Detail"}
        description={orderDetail ? `${orderDetail.restaurantName} • ${formatDateTime(orderDetail.createdAt)}` : undefined}
        maxWidthClass="max-w-xl"
        footer={
          orderDetail && (
            <>
              {canAdminCancel(orderDetail.status) && (
                <Button variant="danger" onClick={() => setCancelTarget(orderDetail)}>
                  Cancel Order (Pre-Prep)
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelectedOrderId(null)}>
                Close
              </Button>
            </>
          )
        }
      >
        {detailQuery.isLoading || !orderDetail ? (
          <LoadingSpinner label="Loading order details..." />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] p-3.5">
              <StatusBadge status={orderDetail.status} />
              {orderDetail.paymentStatus && <StatusBadge status={orderDetail.paymentStatus} />}
              {orderDetail.deliveryStatus && (
                <span className="text-xs font-semibold text-[#52665F]">
                  Delivery: {orderDetail.deliveryStatus}
                </span>
              )}
              {orderDetail.riderName && (
                <span className="text-xs font-bold text-[#0D2621]">
                  Rider: {orderDetail.riderName}
                </span>
              )}
            </div>

            <KeyValueList
              items={[
                {
                  label: "Customer",
                  value: `${orderDetail.customerName || "Customer"}${orderDetail.customerPhone ? ` (${orderDetail.customerPhone})` : ""}`,
                },
                { label: "Restaurant", value: orderDetail.restaurantName },
                { label: "Delivery Address", value: orderDetail.deliveryAddressText },
              ]}
            />

            <div className="divide-y divide-[#E2EBE6] rounded-xl border border-[#E2EBE6]">
              {orderDetail.items.map((item) => (
                <div key={item.id} className="flex justify-between px-3.5 py-2.5 text-xs">
                  <span>
                    <strong className="chovia-tabular">{item.quantity}x</strong> {item.itemName}
                  </span>
                  <span className="chovia-tabular font-bold text-[#0D2621]">{item.lineTotalFormatted}</span>
                </div>
              ))}
            </div>

            <KeyValueList
              items={[
                { label: "Menu Subtotal", value: orderDetail.subtotalFormatted, mono: true },
                {
                  label: "Customer Platform Fee",
                  value: orderDetail.platformFeeFormatted,
                  mono: true,
                },
                {
                  label: "Delivery Fee (Customer Paid)",
                  value: orderDetail.deliveryFeeFormatted,
                  mono: true,
                },
                { label: "Customer Total", value: orderDetail.totalAmountFormatted, mono: true },
                ...(orderDetail.restaurantCommissionMinor !== undefined
                  ? [
                      {
                        label: `Restaurant Commission (${((orderDetail.restaurantCommissionRateBps ?? 1500) / 100).toFixed(2).replace(/\.00$/, "")}%)`,
                        value: formatNairaFromMinor(orderDetail.restaurantCommissionMinor),
                        mono: true,
                      },
                      {
                        label: "Restaurant Net Menu Amount",
                        value:
                          orderDetail.restaurantNetFormatted ??
                          formatNairaFromMinor(
                            Math.max(
                              0,
                              orderDetail.subtotalMinor - orderDetail.restaurantCommissionMinor
                            )
                          ),
                        mono: true,
                      },
                    ]
                  : []),
                ...(orderDetail.deliveryCommissionMinor !== undefined
                  ? [
                      {
                        label: "Delivery Commission (20%)",
                        value: formatNairaFromMinor(orderDetail.deliveryCommissionMinor),
                        mono: true,
                      },
                    ]
                  : []),
                ...(orderDetail.riderEarningsMinor !== undefined
                  ? [
                      {
                        label: "Rider Earnings",
                        value:
                          orderDetail.riderEarningsFormatted ??
                          formatNairaFromMinor(orderDetail.riderEarningsMinor),
                        mono: true,
                      },
                    ]
                  : []),
                ...(orderDetail.refundedAmountMinor
                  ? [
                      {
                        label: "Refunded",
                        value: (
                          <span className="text-red-600">
                            {formatNairaFromMinor(orderDetail.refundedAmountMinor)}
                          </span>
                        ),
                        mono: true,
                      },
                    ]
                  : []),
              ]}
            />

            {orderDetail.statusHistory && orderDetail.statusHistory.length > 0 && (
              <ActivityTimeline
                entries={orderDetail.statusHistory.map((h) => ({
                  id: h.id,
                  title: h.fromStatus ? `${h.fromStatus} -> ${h.toStatus}` : h.toStatus,
                  status: h.toStatus,
                  description: h.reason ?? undefined,
                  timestamp: h.createdAt,
                }))}
              />
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleConfirmCancel}
        title={cancelTarget ? `Cancel Order #${cancelTarget.orderNumber}?` : "Cancel Order"}
        description="Admin cancellations are only permitted prior to kitchen preparation (PENDING_PAYMENT, PENDING, or CONFIRMED) and are recorded in the Audit Log."
        confirmLabel="Cancel Order"
        variant="danger"
        requireReason
        reasonLabel="Cancellation Reason"
        reasonPlaceholder="Explain administrative cancellation reason..."
        loading={cancelOrder.isPending}
      />
    </AdminShell>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense
      fallback={
        <AdminShell>
          <TableSkeleton rows={6} />
        </AdminShell>
      }
    >
      <AdminOrdersContent />
    </Suspense>
  );
}
