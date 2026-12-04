"use client";

import { useRef, useState } from "react";
import {
  AlertIcon,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DataTable,
  ErrorState,
  FormField,
  Input,
  LoadingSpinner,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  StatusBadge,
  TableSkeleton,
  WalletIcon,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useAddRestaurantBankAccount,
  useAvailableBanks,
  useRestaurantBankAccounts,
  useRestaurantMetrics,
  useRestaurantOrders,
  useRestaurantSettlementDetail,
  useRestaurantSettlements,
} from "../../hooks/useRestaurantQueries";
import type { OrderDto } from "../../types/restaurant-portal";

export default function FinancialsPage() {
  const toast = useToast();
  const { activeRestaurant } = useActiveRestaurant();
  const restaurantId = activeRestaurant?.id ?? "";
  const [page, setPage] = useState(1);
  const [selectedSettlementId, setSelectedSettlementId] = useState<string | null>(null);
  const [showAddBankModal, setShowAddBankModal] = useState(false);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const bankAccountIdemKeyRef = useRef<string | null>(null);

  const settlementsQuery = useRestaurantSettlements(restaurantId, 1);
  const settlementDetailQuery = useRestaurantSettlementDetail(restaurantId, selectedSettlementId);
  const bankAccountsQuery = useRestaurantBankAccounts(restaurantId);
  const banksQuery = useAvailableBanks();
  const addBankAccountMutation = useAddRestaurantBankAccount(restaurantId);
  const isOwner = activeRestaurant?.membershipRole === "RESTAURANT_OWNER";

  const handleAddBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankCode || !/^\d{10}$/.test(accountNumber.trim())) {
      toast.error("Invalid bank details", "Select a bank and enter a 10-digit account number.");
      return;
    }
    try {
      bankAccountIdemKeyRef.current ??= `rest-bank-${restaurantId}-${Date.now()}`;
      await addBankAccountMutation.mutateAsync({
        bankCode,
        accountNumber: accountNumber.trim(),
        idempotencyKey: bankAccountIdemKeyRef.current,
      });
      bankAccountIdemKeyRef.current = null;
      toast.success("Bank account added", "Settlement bank account registered.");
      setShowAddBankModal(false);
      setBankCode("");
      setAccountNumber("");
    } catch (err) {
      toast.error("Failed to add bank account", normalizeApiError(err).message);
    }
  };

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
    Boolean(restaurantId),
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
      render: (row) => (
        <span className="font-semibold text-[#0D2621]">{row.subtotalFormatted}</span>
      ),
    },
    {
      key: "commission",
      header: "Recorded Platform Commission",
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
      header: "Est. After Commission*",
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
        description="Delivered order subtotals, recorded platform commissions, and refunds shown separately."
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
              label="Recorded Platform Commission"
              value={formatNairaFromMinor(metrics.financialSummary.totalCommissionMinor)}
              hint="Commission snapshots on delivered orders"
              icon={<WalletIcon size={20} />}
              accent="warning"
            />
            <StatCard
              label="Estimated After Commission"
              value={formatNairaFromMinor(
                metrics.financialSummary.estimatedNetAfterCommissionMinor,
              )}
              hint={`Before refund allocation and payouts · Refunds recorded: ${formatNairaFromMinor(metrics.financialSummary.totalRefundedMinor)}`}
              icon={<WalletIcon size={20} />}
              accent="gold"
            />
          </div>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Delivered Orders Financial Breakdown</CardTitle>
                <CardDescription>
                  Estimates subtract the recorded commission only. Refund allocation and bank
                  settlements are not reflected in this figure.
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
                      const net = Math.max(
                        0,
                        row.subtotalMinor - (row.restaurantCommissionMinor ?? 0),
                      );
                      return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="chovia-tabular text-sm font-bold text-[#0D2621]">
                                #{row.orderNumber}
                              </p>
                              <p className="text-xs text-[#64786E]">
                                {formatDateTime(row.createdAt)}
                              </p>
                            </div>
                            <StatusBadge status={row.paymentStatus ?? "SUCCESS"} />
                          </div>
                          <div className="flex items-center justify-between border-t border-[#E2EBE6] pt-2 text-xs">
                            <span className="text-[#52665F]">
                              Subtotal: {row.subtotalFormatted}
                            </span>
                            <span className="chovia-tabular font-bold text-[#235347]">
                              Before refunds: {formatNairaFromMinor(net)}
                            </span>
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

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Weekly Settlement Statements</CardTitle>
                <CardDescription>
                  Orders clear a 7-calendar-day reconciliation hold before appearing on a weekly
                  settlement statement. Payouts require manual admin approval.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] p-3 text-xs text-[#0D2621]">
                <div className="space-y-1">
                  <p className="font-bold">Settlement Bank Accounts</p>
                  {bankAccountsQuery.data && bankAccountsQuery.data.length > 0 ? (
                    bankAccountsQuery.data.map((acc) => (
                      <p key={acc.id} className="text-[#52665F]">
                        {acc.bankName} · {acc.accountNumber} ({acc.accountName ?? "Pending"}) —{" "}
                        <strong>{acc.status}</strong>
                      </p>
                    ))
                  ) : (
                    <p className="text-[#64786E]">
                      No settlement bank account registered yet.
                    </p>
                  )}
                </div>
                {isOwner && (
                  <Button size="sm" variant="secondary" onClick={() => setShowAddBankModal(true)}>
                    Add Bank Account
                  </Button>
                )}
              </div>

              {settlementsQuery.isLoading ? (
                <TableSkeleton rows={3} />
              ) : (settlementsQuery.data?.items?.length ?? 0) === 0 ? (
                <p className="text-xs text-[#64786E]">
                  No weekly settlement statements generated yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {(settlementsQuery.data?.items ?? []).map((stl) => (
                    <div
                      key={stl.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2EBE6] p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-[#0D2621]">
                          {stl.periodStart} → {stl.periodEnd}
                        </p>
                        <p className="text-[#64786E]">
                          Gross {formatNairaFromMinor(stl.grossMinor)} · Commission{" "}
                          {formatNairaFromMinor(stl.commissionMinor)} · {stl.lineCount ?? 0} orders
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-[#235347]">
                          Net {formatNairaFromMinor(stl.netPayableMinor)}
                        </span>
                        <StatusBadge status={stl.status} />
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedSettlementId(stl.id)}
                        >
                          Details
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <Modal
        open={Boolean(selectedSettlementId)}
        onClose={() => setSelectedSettlementId(null)}
        title="Settlement Statement Details"
        description={
          settlementDetailQuery.data
            ? `${settlementDetailQuery.data.periodStart} → ${settlementDetailQuery.data.periodEnd} · Status: ${settlementDetailQuery.data.status}`
            : undefined
        }
      >
        {settlementDetailQuery.isLoading ? (
          <LoadingSpinner label="Loading settlement lines..." />
        ) : settlementDetailQuery.data ? (
          <div className="space-y-3 text-xs text-[#0D2621]">
            <p>
              Net Payable:{" "}
              <strong>{formatNairaFromMinor(settlementDetailQuery.data.netPayableMinor)}</strong>
              {settlementDetailQuery.data.payoutReference
                ? ` · Ref: ${settlementDetailQuery.data.payoutReference}`
                : ""}
            </p>
            <div className="max-h-64 space-y-1.5 overflow-y-auto border-t border-[#E2EBE6] pt-2">
              {(settlementDetailQuery.data.lines ?? []).map((line) => (
                <div key={line.id} className="flex items-center justify-between">
                  <span>Order #{line.orderNumber ?? line.orderId}</span>
                  <span>
                    Gross {formatNairaFromMinor(line.grossMinor)} − Comm{" "}
                    {formatNairaFromMinor(line.commissionMinor)} ={" "}
                    <strong>{formatNairaFromMinor(line.netPayableMinor)}</strong>
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={showAddBankModal}
        onClose={() => setShowAddBankModal(false)}
        title="Register Settlement Bank Account"
        description="Add a verified Nigerian bank account for weekly restaurant payouts."
      >
        <form onSubmit={handleAddBankAccount} className="space-y-4">
          <FormField label="Bank" htmlFor="rest-bank-select" required>
            <Select
              id="rest-bank-select"
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
            >
              <option value="">Select bank...</option>
              {(banksQuery.data ?? []).map((bank) => (
                <option key={bank.code} value={bank.code}>
                  {bank.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Account Number (10 digits)" htmlFor="rest-account-number" required>
            <Input
              id="rest-account-number"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              placeholder="0123456789"
              maxLength={10}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setShowAddBankModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={addBankAccountMutation.isPending}>
              Save Bank Account
            </Button>
          </div>
        </form>
      </Modal>
    </RestaurantShell>
  );
}
