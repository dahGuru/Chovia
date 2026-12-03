"use client";

import { useState } from "react";
import {
  Button,
  DataTable,
  ErrorState,
  FilterBar,
  FormField,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Textarea,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import {
  BonusesTab,
  CouponsTab,
  SettlementsTab,
  WalletRefundsTab,
} from "../../components/FinancialOperationsTabs";
import {
  useAdminPayments,
  useAdminRefunds,
  useRequestRefund,
  useReconcilePayment,
} from "../../hooks/useAdminQueries";
import type {
  AdminPaymentDto,
  AdminRefundDto,
  PaymentStatus,
  RefundStatus,
} from "../../types/admin-portal";

export default function AdminPaymentsPage() {
  const toast = useToast();
  const [sectionTab, setSectionTab] = useState<
    "PAYMENTS" | "REFUNDS" | "SETTLEMENTS" | "WALLET_REFUNDS" | "BONUSES" | "COUPONS"
  >("PAYMENTS");

  // Payments state
  const [paymentStatus, setPaymentStatus] = useState<string>("ALL");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentPage, setPaymentPage] = useState(1);

  // Refunds state
  const [refundStatus, setRefundStatus] = useState<string>("ALL");
  const [refundPage, setRefundPage] = useState(1);

  // Initiate Refund Modal
  const [refundTarget, setRefundTarget] = useState<AdminPaymentDto | null>(null);
  const [refundAmountNaira, setRefundAmountNaira] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [reconcileTarget, setReconcileTarget] = useState<AdminPaymentDto | null>(null);
  const [reconcileReason, setReconcileReason] = useState("");

  const paymentsQuery = useAdminPayments({
    ...(paymentStatus !== "ALL" ? { status: paymentStatus as PaymentStatus } : {}),
    ...(paymentSearch.trim() ? { search: paymentSearch.trim() } : {}),
    page: paymentPage,
    limit: 15,
  });

  const refundsQuery = useAdminRefunds({
    ...(refundStatus !== "ALL" ? { status: refundStatus as RefundStatus } : {}),
    page: refundPage,
    limit: 15,
  });

  const requestRefund = useRequestRefund();
  const reconcilePayment = useReconcilePayment();

  const openRefundModal = (payment: AdminPaymentDto) => {
    setRefundTarget(payment);
    setRefundAmountNaira((payment.remainingRefundableMinor / 100).toFixed(2).replace(/\.00$/, ""));
    setRefundReason("");
  };

  const handleReconcilePayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reconcileTarget || reconcileReason.trim().length < 5) {
      toast.error(
        "Audit reason required",
        "Enter at least five characters explaining the reconciliation.",
      );
      return;
    }
    try {
      const result = await reconcilePayment.mutateAsync({
        paymentId: reconcileTarget.id,
        reason: reconcileReason.trim(),
      });
      toast.success("Payment checked", `Provider reconciliation returned ${result.status}.`);
      setReconcileTarget(null);
      setReconcileReason("");
    } catch (error) {
      toast.error("Reconciliation failed", normalizeApiError(error).message);
    }
  };

  const handleSubmitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget) return;

    const amountMinor = Math.round(Number(refundAmountNaira) * 100);
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      toast.error("Invalid refund amount", "Enter a positive NGN amount.");
      return;
    }
    if (amountMinor > refundTarget.remainingRefundableMinor) {
      toast.error(
        "Amount exceeds remaining balance",
        `Maximum refundable amount is ${formatNairaFromMinor(refundTarget.remainingRefundableMinor)}.`,
      );
      return;
    }
    if (refundReason.trim().length < 3) {
      toast.error("Reason required", "Enter at least 3 characters explaining the refund.");
      return;
    }

    try {
      await requestRefund.mutateAsync({
        orderId: refundTarget.orderId,
        amountMinor,
        reason: refundReason.trim(),
      });
      toast.success(
        "Refund submitted",
        `Refund for #${refundTarget.orderNumber} sent to Paystack & logged.`,
      );
      setRefundTarget(null);
    } catch (err) {
      toast.error("Refund failed", normalizeApiError(err).message);
    }
  };

  const paymentColumns: TableColumn<AdminPaymentDto>[] = [
    {
      key: "ref",
      header: "Reference / Order",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">#{row.orderNumber}</p>
          <p className="text-xs text-[#64786E] font-mono">{row.providerReference}</p>
          {row.attempts.map((attempt) => (
            <p key={attempt.reference} className="mt-1 text-[10px] text-[#64786E]">
              Attempt {attempt.attemptNumber}: {attempt.reference} · {attempt.status}
            </p>
          ))}
        </div>
      ),
    },
    {
      key: "parties",
      header: "Restaurant & Customer",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#0D2621]">{row.restaurantName}</p>
          <p className="text-[#64786E]">{row.customerName || "Customer"}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Paid Amount",
      align: "right",
      render: (row) => <span className="font-bold text-[#0D2621]">{row.amountFormatted}</span>,
    },
    {
      key: "refundable",
      header: "Refunded / Remaining",
      align: "right",
      render: (row) => (
        <div className="text-xs">
          <p className="text-[#52665F]">
            Refunded: {formatNairaFromMinor(row.refundedAmountMinor)}
          </p>
          <p className="font-semibold text-[#235347]">
            Remaining: {formatNairaFromMinor(row.remainingRefundableMinor)}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={row.status} />
          <StatusBadge status={row.orderStatus} />
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-2">
          {row.status === "SUCCESS" && row.remainingRefundableMinor > 0 && (
            <Button size="sm" variant="outline" onClick={() => openRefundModal(row)}>
              Refund
            </Button>
          )}
          {row.attempts.some((attempt) => attempt.status !== "SUCCESS") && (
            <Button size="sm" variant="ghost" onClick={() => setReconcileTarget(row)}>
              Reconcile
            </Button>
          )}
        </div>
      ),
    },
  ];

  const refundColumns: TableColumn<AdminRefundDto>[] = [
    {
      key: "order",
      header: "Order & Refund ID",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">#{row.orderNumber}</p>
          <p className="text-xs text-[#64786E]">{row.providerRefundId || row.id.slice(0, 8)}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (row) => <span className="font-bold text-[#0D2621]">{row.amountFormatted}</span>,
    },
    {
      key: "reason",
      header: "Reason / Notes",
      render: (row) => (
        <div className="text-xs max-w-xs">
          <p className="text-[#0D2621]">{row.reason || "—"}</p>
          {row.failureReason && <p className="text-red-600">{row.failureReason}</p>}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "requestedAt",
      header: "Requested",
      render: (row) => (
        <span className="text-xs text-[#64786E]">{formatDateTime(row.requestedAt)}</span>
      ),
    },
  ];

  return (
    <AdminShell>
      <PageHeader
        title="Payments & Refunds"
        description="Inspect Paystack payment records and initiate locked, balance-verified refunds."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Payments & Refunds" }]}
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "PAYMENTS", label: "Payments Ledger" },
            { id: "REFUNDS", label: "Paystack Refunds" },
            { id: "SETTLEMENTS", label: "Restaurant Settlements" },
            { id: "WALLET_REFUNDS", label: "Wallet Refunds" },
            { id: "BONUSES", label: "Bonuses" },
            { id: "COUPONS", label: "Coupons" },
          ]}
          activeId={sectionTab}
          onChange={(id) =>
            setSectionTab(
              id as
                | "PAYMENTS"
                | "REFUNDS"
                | "SETTLEMENTS"
                | "WALLET_REFUNDS"
                | "BONUSES"
                | "COUPONS",
            )
          }
        />

        {sectionTab === "SETTLEMENTS" ? (
          <SettlementsTab />
        ) : sectionTab === "WALLET_REFUNDS" ? (
          <WalletRefundsTab />
        ) : sectionTab === "BONUSES" ? (
          <BonusesTab />
        ) : sectionTab === "COUPONS" ? (
          <CouponsTab />
        ) : sectionTab === "PAYMENTS" ? (
          <div className="space-y-4">
            <Tabs
              items={[
                { id: "ALL", label: "All Payments" },
                { id: "SUCCESS", label: "Paid" },
                { id: "PENDING", label: "Pending" },
                { id: "FAILED", label: "Failed" },
                { id: "ABANDONED", label: "Abandoned" },
              ]}
              activeId={paymentStatus}
              onChange={(id) => {
                setPaymentStatus(id);
                setPaymentPage(1);
              }}
            />

            <FilterBar>
              <SearchInput
                value={paymentSearch}
                onChange={(val) => {
                  setPaymentSearch(val);
                  setPaymentPage(1);
                }}
                placeholder="Search order #, Paystack ref, or store..."
                className="w-full sm:w-96"
              />
            </FilterBar>

            {paymentsQuery.isLoading ? (
              <TableSkeleton rows={6} />
            ) : paymentsQuery.isError ? (
              <ErrorState
                title="Could not load payments"
                message={normalizeApiError(paymentsQuery.error).message}
                onRetry={() => void paymentsQuery.refetch()}
              />
            ) : (
              <>
                <DataTable
                  columns={paymentColumns}
                  data={paymentsQuery.data?.items ?? []}
                  rowKey={(r) => r.id}
                  emptyTitle="No payment transactions found"
                  emptyDescription="Initialized and verified checkout payments will appear here."
                />
                {paymentsQuery.data && (
                  <Pagination
                    page={paymentsQuery.data.page}
                    limit={paymentsQuery.data.limit}
                    totalPages={paymentsQuery.data.totalPages}
                    total={paymentsQuery.data.total}
                    onPageChange={setPaymentPage}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs
              items={[
                { id: "ALL", label: "All Refunds" },
                { id: "REFUND_PENDING", label: "Pending" },
                { id: "PROCESSING", label: "Processing" },
                { id: "REFUNDED", label: "Refunded" },
                { id: "FAILED", label: "Failed" },
              ]}
              activeId={refundStatus}
              onChange={(id) => {
                setRefundStatus(id);
                setRefundPage(1);
              }}
            />

            {refundsQuery.isLoading ? (
              <TableSkeleton rows={6} />
            ) : refundsQuery.isError ? (
              <ErrorState
                title="Could not load refunds"
                message={normalizeApiError(refundsQuery.error).message}
                onRetry={() => void refundsQuery.refetch()}
              />
            ) : (
              <>
                <DataTable
                  columns={refundColumns}
                  data={refundsQuery.data?.items ?? []}
                  rowKey={(r) => r.id}
                  emptyTitle="No refunds recorded"
                  emptyDescription="Refund requests and Paystack reconciliations will appear here."
                />
                {refundsQuery.data && (
                  <Pagination
                    page={refundsQuery.data.page}
                    limit={refundsQuery.data.limit}
                    totalPages={refundsQuery.data.totalPages}
                    total={refundsQuery.data.total}
                    onPageChange={setRefundPage}
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(refundTarget)}
        onClose={() => setRefundTarget(null)}
        title={refundTarget ? `Refund Order #${refundTarget.orderNumber}` : "Initiate Refund"}
        description={
          refundTarget
            ? `Remaining refundable balance: ${formatNairaFromMinor(refundTarget.remainingRefundableMinor)}`
            : undefined
        }
        footer={
          <>
            <Button variant="outline" onClick={() => setRefundTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="refund-form"
              variant="danger"
              loading={requestRefund.isPending}
            >
              Issue Paystack Refund
            </Button>
          </>
        }
      >
        <form id="refund-form" onSubmit={handleSubmitRefund} className="space-y-4">
          <FormField
            label="Refund Amount (NGN)"
            htmlFor="refund-amount"
            hint={
              refundTarget
                ? `Max ${formatNairaFromMinor(refundTarget.remainingRefundableMinor)}`
                : undefined
            }
            required
          >
            <Input
              id="refund-amount"
              type="number"
              step="0.01"
              min="1"
              value={refundAmountNaira}
              onChange={(e) => setRefundAmountNaira(e.target.value)}
            />
          </FormField>

          <FormField label="Audit Reason" htmlFor="refund-reason" required>
            <Textarea
              id="refund-reason"
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Explain why this refund is being issued..."
            />
          </FormField>
        </form>
      </Modal>
      <Modal
        open={Boolean(reconcileTarget)}
        onClose={() => setReconcileTarget(null)}
        title={
          reconcileTarget
            ? `Reconcile Payment #${reconcileTarget.orderNumber}`
            : "Reconcile Payment"
        }
        description="This checks each immutable provider attempt and records your reason in the audit log."
        footer={
          <>
            <Button variant="outline" onClick={() => setReconcileTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="reconcile-form" loading={reconcilePayment.isPending}>
              Check Paystack
            </Button>
          </>
        }
      >
        <form id="reconcile-form" onSubmit={handleReconcilePayment} className="space-y-4">
          <FormField label="Audit Reason" htmlFor="reconcile-reason" required>
            <Textarea
              id="reconcile-reason"
              value={reconcileReason}
              onChange={(event) => setReconcileReason(event.target.value)}
              placeholder="Explain why this payment needs reconciliation..."
            />
          </FormField>
        </form>
      </Modal>
    </AdminShell>
  );
}
