"use client";

import { useState } from "react";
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
  StatusBadge,
  TableSkeleton,
  Tabs,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useOrderActions,
  useOrderDetail,
  useRestaurantMetrics,
  useRestaurantOrders,
} from "../../hooks/useRestaurantQueries";
import type { OrderDto } from "../../types/restaurant-portal";

export default function OrdersPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";

  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<OrderDto | null>(null);

  const { data: metrics } = useRestaurantMetrics(restaurantId);
  const {
    data: ordersData,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useRestaurantOrders(
    {
      restaurantId,
      ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
      ...(search.trim() ? { search: search.trim() } : {}),
      page,
      limit: 15,
    },
    Boolean(restaurantId)
  );

  const { data: orderDetail, isLoading: detailLoading } = useOrderDetail(selectedOrderId);
  const { acceptOrder, markOrderReady, rejectOrder } = useOrderActions(restaurantId);

  const handleAccept = async (order: OrderDto) => {
    try {
      await acceptOrder.mutateAsync(order.id);
      toast.success("Order accepted", `Order #${order.orderNumber} is now PREPARING.`);
    } catch (err) {
      toast.error("Could not accept order", normalizeApiError(err).message);
    }
  };

  const handleReady = async (order: OrderDto) => {
    try {
      await markOrderReady.mutateAsync(order.id);
      toast.success("Order ready", `Order #${order.orderNumber} is marked READY for dispatch.`);
    } catch (err) {
      toast.error("Could not mark order ready", normalizeApiError(err).message);
    }
  };

  const handleConfirmReject = async (reason?: string) => {
    if (!rejectTarget || !reason) return;
    try {
      await rejectOrder.mutateAsync({ orderId: rejectTarget.id, reason });
      toast.success("Order rejected", `Order #${rejectTarget.orderNumber} rejected.`);
      setRejectTarget(null);
      if (selectedOrderId === rejectTarget.id) {
        setSelectedOrderId(null);
      }
    } catch (err) {
      toast.error("Could not reject order", normalizeApiError(err).message);
    }
  };

  const tabItems = [
    { id: "ALL", label: "All" },
    { id: "CONFIRMED", label: "New Orders", count: metrics?.countsByStatus.confirmed },
    { id: "PREPARING", label: "Preparing", count: metrics?.countsByStatus.preparing },
    { id: "READY", label: "Ready", count: metrics?.countsByStatus.ready },
    { id: "ASSIGNED", label: "Rider Assigned", count: metrics?.countsByStatus.assigned },
    { id: "OUT_FOR_DELIVERY", label: "In Transit", count: metrics?.countsByStatus.outForDelivery },
    { id: "DELIVERED", label: "Delivered", count: metrics?.countsByStatus.delivered },
    { id: "REJECTED", label: "Rejected", count: metrics?.countsByStatus.rejected },
    { id: "CANCELLED", label: "Cancelled", count: metrics?.countsByStatus.cancelled },
  ];

  const columns: TableColumn<OrderDto>[] = [
    {
      key: "order",
      header: "Order",
      render: (row) => (
        <div>
          <p className="chovia-tabular font-bold text-[#0D2621]">#{row.orderNumber}</p>
          <p className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (row) => (
        <div>
          <p className="font-semibold text-[#0D2621]">{row.customerName || "CHOVIA Customer"}</p>
          <p className="max-w-[210px] truncate text-xs text-[#64786E]">{row.deliveryAddressText}</p>
        </div>
      ),
    },
    {
      key: "items",
      header: "Items",
      render: (row) => (
        <span className="text-xs text-[#52665F]">
          {row.items.slice(0, 2).map((i) => `${i.quantity}x ${i.itemName}`).join(", ")}
          {row.items.length > 2 ? ` +${row.items.length - 2} more` : ""}
        </span>
      ),
    },
    {
      key: "subtotal",
      header: "Menu Subtotal",
      align: "right",
      render: (row) => <span className="chovia-tabular font-bold text-[#0D2621]">{row.subtotalFormatted}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={row.status} />
          {row.paymentStatus && (
            <span className="text-[11px] font-medium text-[#64786E]">Pay: {row.paymentStatus}</span>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {row.status === "CONFIRMED" && (
            <>
              <Button
                size="sm"
                loading={acceptOrder.isPending}
                onClick={() => void handleAccept(row)}
              >
                Accept
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setRejectTarget(row)}
              >
                Reject
              </Button>
            </>
          )}
          {row.status === "PREPARING" && (
            <Button
              size="sm"
              variant="gold"
              loading={markOrderReady.isPending}
              onClick={() => void handleReady(row)}
            >
              Mark Ready
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelectedOrderId(row.id)}>
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  return (
    <RestaurantShell>
      <PageHeader
        title="Orders Queue"
        description="Accept paid incoming orders (CONFIRMED), prepare dishes, and signal riders when orders are READY."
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
          items={tabItems}
          activeId={statusFilter}
          onChange={(id) => {
            setStatusFilter(id);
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
            placeholder="Search order # or customer..."
            className="w-full sm:w-96"
          />
          <p className="text-xs text-[#64786E]">
            Live polling every 15s. Paid orders start in <strong className="text-[#0D2621]">CONFIRMED</strong>.
          </p>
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
              data={ordersData?.items ?? []}
              rowKey={(r) => r.id}
              onRowClick={(r) => setSelectedOrderId(r.id)}
              mobileCardRender={(row) => (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="chovia-tabular text-sm font-bold text-[#0D2621]">#{row.orderNumber}</p>
                      <p className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                  <div className="text-xs text-[#52665F]">
                    <p className="font-semibold text-[#0D2621]">{row.customerName || "CHOVIA Customer"}</p>
                    <p className="mt-0.5 line-clamp-1">{row.items.map((i) => `${i.quantity}x ${i.itemName}`).join(", ")}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#E2EBE6] pt-2.5" onClick={(e) => e.stopPropagation()}>
                    <span className="chovia-tabular text-sm font-bold text-[#0D2621]">{row.subtotalFormatted}</span>
                    <div className="flex items-center gap-2">
                      {row.status === "CONFIRMED" && (
                        <>
                          <Button size="sm" loading={acceptOrder.isPending} onClick={() => void handleAccept(row)}>
                            Accept
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setRejectTarget(row)}>
                            Reject
                          </Button>
                        </>
                      )}
                      {row.status === "PREPARING" && (
                        <Button size="sm" variant="gold" loading={markOrderReady.isPending} onClick={() => void handleReady(row)}>
                          Ready
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setSelectedOrderId(row.id)}>
                        Inspect
                      </Button>
                    </div>
                  </div>
                </div>
              )}
              emptyTitle="No matching orders"
              emptyDescription="Orders matching the selected status or search query will show here."
            />
            {ordersData && (
              <Pagination
                page={ordersData.page}
                limit={ordersData.limit}
                totalPages={ordersData.totalPages}
                total={ordersData.total}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </div>

      <Drawer
        open={Boolean(selectedOrderId)}
        onClose={() => setSelectedOrderId(null)}
        title={orderDetail ? `Order #${orderDetail.orderNumber}` : "Order Details"}
        description={orderDetail ? formatDateTime(orderDetail.createdAt) : undefined}
        maxWidthClass="max-w-xl"
        footer={
          orderDetail && (
            <>
              {orderDetail.status === "CONFIRMED" && (
                <>
                  <Button variant="danger" onClick={() => setRejectTarget(orderDetail)}>
                    Reject Order
                  </Button>
                  <Button
                    loading={acceptOrder.isPending}
                    onClick={() => void handleAccept(orderDetail)}
                  >
                    Accept Order (Start Preparing)
                  </Button>
                </>
              )}
              {orderDetail.status === "PREPARING" && (
                <Button
                  variant="gold"
                  loading={markOrderReady.isPending}
                  onClick={() => void handleReady(orderDetail)}
                >
                  Mark Ready for Pickup
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelectedOrderId(null)}>
                Close
              </Button>
            </>
          )
        }
      >
        {detailLoading || !orderDetail ? (
          <LoadingSpinner label="Loading order details..." />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={orderDetail.status} />
                {orderDetail.paymentStatus && <StatusBadge status={orderDetail.paymentStatus} />}
                {orderDetail.deliveryStatus && (
                  <span className="text-xs font-semibold text-[#52665F]">
                    Delivery: {orderDetail.deliveryStatus}
                  </span>
                )}
              </div>
              {orderDetail.riderName && (
                <span className="text-xs font-bold text-[#0D2621]">
                  Rider: {orderDetail.riderName}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2EBE6] p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64786E]">
                  Customer
                </p>
                <p className="mt-1 font-bold text-[#0D2621]">
                  {orderDetail.customerName || "CHOVIA Customer"}
                </p>
                {orderDetail.customerPhone && (
                  <p className="text-xs text-[#52665F]">{orderDetail.customerPhone}</p>
                )}
              </div>
              <div className="rounded-xl border border-[#E2EBE6] p-3.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#64786E]">
                  Delivery Destination
                </p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-[#0D2621]">
                  {orderDetail.deliveryAddressText}
                </p>
                {orderDetail.deliveryDistanceKm != null && (
                  <p className="mt-1 text-xs text-[#64786E]">
                    Distance: {orderDetail.deliveryDistanceKm.toFixed(1)} km
                  </p>
                )}
              </div>
            </div>

            {(orderDetail.rejectionReason || orderDetail.cancelledReason) && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700">
                <strong>Reason: </strong>
                {orderDetail.rejectionReason || orderDetail.cancelledReason}
              </div>
            )}

            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#64786E]">
                Order Items
              </h4>
              <div className="divide-y divide-[#E2EBE6] rounded-xl border border-[#E2EBE6]">
                {orderDetail.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between px-3.5 py-2.5">
                    <div>
                      <span className="chovia-tabular font-bold text-[#0D2621]">{item.quantity}x </span>
                      <span className="font-medium text-[#0D2621]">{item.itemName}</span>
                      <span className="ml-2 text-xs text-[#64786E]">({item.unitPriceFormatted} each)</span>
                    </div>
                    <span className="chovia-tabular font-bold text-[#0D2621]">{item.lineTotalFormatted}</span>
                  </div>
                ))}
              </div>
            </div>

            <KeyValueList
              items={[
                { label: "Menu Subtotal", value: orderDetail.subtotalFormatted, mono: true },
                ...(orderDetail.restaurantCommissionMinor !== undefined
                  ? [
                      {
                        label: "Restaurant Commission (15%)",
                        value: (
                          <span className="text-red-600">
                            -{formatNairaFromMinor(orderDetail.restaurantCommissionMinor)}
                          </span>
                        ),
                        mono: true,
                      },
                      {
                        label: "Restaurant Net Menu Amount",
                        value: (
                          <span className="font-bold text-[#235347]">
                            {orderDetail.restaurantNetFormatted ??
                              formatNairaFromMinor(
                                Math.max(
                                  0,
                                  orderDetail.subtotalMinor - orderDetail.restaurantCommissionMinor
                                )
                              )}
                          </span>
                        ),
                        mono: true,
                      },
                    ]
                  : []),
                {
                  label: "Customer Platform Fee",
                  value: orderDetail.platformFeeFormatted,
                  mono: true,
                },
                { label: "Delivery Fee (Customer Paid)", value: orderDetail.deliveryFeeFormatted, mono: true },
                { label: "Customer Order Total", value: orderDetail.totalAmountFormatted, mono: true },
                ...(orderDetail.refundedAmountMinor
                  ? [
                      {
                        label: "Refunded Amount",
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
              <div>
                <h4 className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[#64786E]">
                  Status Timeline
                </h4>
                <ActivityTimeline
                  entries={orderDetail.statusHistory.map((h) => ({
                    id: h.id,
                    title: h.fromStatus ? `${h.fromStatus} -> ${h.toStatus}` : h.toStatus,
                    status: h.toStatus,
                    description: h.reason ?? undefined,
                    timestamp: h.createdAt,
                  }))}
                />
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleConfirmReject}
        title={rejectTarget ? `Reject Order #${rejectTarget.orderNumber}` : "Reject Order"}
        description="Rejecting a confirmed order cancels kitchen fulfillment and triggers a refund workflow where applicable. Provide a clear reason."
        confirmLabel="Reject Order"
        variant="danger"
        requireReason
        reasonLabel="Rejection Reason"
        reasonPlaceholder="e.g., Item sold out or kitchen closed early..."
        loading={rejectOrder.isPending}
      />
    </RestaurantShell>
  );
}
