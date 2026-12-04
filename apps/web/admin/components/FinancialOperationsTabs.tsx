"use client";

import { useRef, useState } from "react";
import {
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
  Modal,
  Select,
  StatusBadge,
  TableSkeleton,
  Textarea,
  formatDateTime,
  formatNairaFromMinor,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import {
  useAdminBonuses,
  useAdminCoupons,
  useAdminSettlements,
  useAdminWalletRefunds,
  useCreateCoupon,
  useCreateWalletRefund,
  useGenerateWeeklySettlements,
  useIssueBonus,
  useReconcileWithdrawal,
  useReverseBonus,
  useSettlementAction,
  useWalletRefundDecision,
} from "../hooks/useAdminQueries";
import type {
  AdminBonusGrantDto,
  AdminCouponDto,
  AdminSettlementDto,
  AdminWalletRefundDto,
} from "../types/admin-portal";

export function SettlementsTab() {
  const toast = useToast();
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [actionModal, setActionModal] = useState<null | {
    action: "APPROVE" | "REJECT" | "PAYOUT" | "RECONCILE";
    settlement: AdminSettlementDto;
  }>(null);
  const [actionReason, setActionReason] = useState("");

  const settlementsQuery = useAdminSettlements({ page: 1, limit: 25 });
  const generateMutation = useGenerateWeeklySettlements();
  const actionMutation = useSettlementAction();

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodStart || !periodEnd) {
      toast.error("Dates required", "Select both periodStart and periodEnd.");
      return;
    }
    try {
      const res = await generateMutation.mutateAsync({
        periodStart,
        periodEnd,
        idempotencyKey: `gen-stl-${periodStart}-${periodEnd}-${Date.now()}`,
      });
      toast.success(
        "Weekly settlements processed",
        `Created: ${res.createdCount}, Skipped: ${res.skippedCount}.`,
      );
    } catch (err) {
      toast.error("Generation failed", normalizeApiError(err).message);
    }
  };

  const handleSettlementAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal || actionReason.trim().length < 5) {
      toast.error("Reason required", "Enter at least 5 characters for the audit log.");
      return;
    }
    try {
      await actionMutation.mutateAsync({
        action: actionModal.action,
        settlementId: actionModal.settlement.id,
        reason: actionReason.trim(),
        idempotencyKey: `stl-${actionModal.action.toLowerCase()}-${actionModal.settlement.id}-${Date.now()}`,
      });
      toast.success("Settlement updated", `Action ${actionModal.action} completed.`);
      setActionModal(null);
      setActionReason("");
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminSettlementDto>[] = [
    {
      key: "restaurant",
      header: "Restaurant / Period",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">{row.restaurantName ?? row.restaurantId}</p>
          <p className="text-xs text-[#64786E]">
            {row.periodStart} → {row.periodEnd} ({row.lineCount ?? 0} orders)
          </p>
        </div>
      ),
    },
    {
      key: "gross",
      header: "Gross / Commission",
      align: "right",
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0D2621]">{formatNairaFromMinor(row.grossMinor)}</p>
          <p className="text-red-600">-{formatNairaFromMinor(row.commissionMinor)}</p>
        </div>
      ),
    },
    {
      key: "net",
      header: "Net Payable",
      align: "right",
      render: (row) => (
        <span className="font-bold text-[#235347]">{formatNairaFromMinor(row.netPayableMinor)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {(row.status === "PENDING_REVIEW" || row.status === "DRAFT") && (
            <>
              <Button
                size="sm"
                onClick={() => {
                  setActionModal({ action: "APPROVE", settlement: row });
                  setActionReason("");
                }}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setActionModal({ action: "REJECT", settlement: row });
                  setActionReason("");
                }}
              >
                Reject
              </Button>
            </>
          )}
          {(row.status === "APPROVED" || row.status === "FAILED") && (
            <Button
              size="sm"
              onClick={() => {
                setActionModal({ action: "PAYOUT", settlement: row });
                setActionReason("");
              }}
            >
              Manual Payout
            </Button>
          )}
          {row.status === "PROCESSING" && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setActionModal({ action: "RECONCILE", settlement: row });
                setActionReason("");
              }}
            >
              Reconcile
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Generate Weekly Restaurant Settlements</CardTitle>
            <CardDescription>
              Applies 7-calendar-day reconciliation hold. Generates statements for manual review;
              automated payouts remain disabled.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleGenerate} className="flex flex-wrap items-end gap-3">
            <FormField label="Period Start">
              <Input
                type="date"
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </FormField>
            <FormField label="Period End">
              <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
            </FormField>
            <Button type="submit" loading={generateMutation.isPending}>
              Generate Statements
            </Button>
          </form>
        </CardContent>
      </Card>

      {settlementsQuery.isLoading ? (
        <TableSkeleton rows={5} />
      ) : settlementsQuery.isError ? (
        <ErrorState
          title="Could not load settlements"
          message={normalizeApiError(settlementsQuery.error).message}
          onRetry={() => void settlementsQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          data={settlementsQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No restaurant settlements yet"
          emptyDescription="Generate a weekly settlement period above to review and approve payouts."
        />
      )}

      <Modal
        open={Boolean(actionModal)}
        onClose={() => setActionModal(null)}
        title={actionModal ? `Settlement ${actionModal.action}` : "Settlement Action"}
        description={
          actionModal
            ? `${actionModal.settlement.restaurantName ?? actionModal.settlement.restaurantId} · ${formatNairaFromMinor(actionModal.settlement.netPayableMinor)}`
            : undefined
        }
      >
        <form onSubmit={handleSettlementAction} className="space-y-4">
          <FormField label="Audit Reason" required>
            <Textarea
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Enter audit reason (min 5 chars)..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setActionModal(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={actionMutation.isPending}>
              Confirm {actionModal?.action}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function WalletRefundsTab() {
  const toast = useToast();
  const refundsQuery = useAdminWalletRefunds({ page: 1, limit: 25 });
  const createRefundMutation = useCreateWalletRefund();
  const reconcileWithdrawalMutation = useReconcileWithdrawal();
  const decisionMutation = useWalletRefundDecision();
  const [decisionTarget, setDecisionTarget] = useState<null | {
    refund: AdminWalletRefundDto;
    decision: "APPROVE" | "REJECT";
  }>(null);
  const [reason, setReason] = useState("");
  const [newOrderId, setNewOrderId] = useState("");
  const [newAmountNaira, setNewAmountNaira] = useState("");
  const [newEligibility, setNewEligibility] = useState<
    "CUSTOMER_CHOICE" | "SERVICE_RECOVERY_EXCEPTION"
  >("SERVICE_RECOVERY_EXCEPTION");
  const [newReason, setNewReason] = useState("");
  const [withdrawalId, setWithdrawalId] = useState("");
  const [withdrawalReason, setWithdrawalReason] = useState("");
  const createRefundIdemKeyRef = useRef<string | null>(null);

  const handleCreateWalletRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = Math.round(Number(newAmountNaira) * 100);
    if (!newOrderId.trim() || !Number.isFinite(amountMinor) || amountMinor <= 0 || newReason.trim().length < 5) {
      toast.error("Invalid refund details", "Enter a valid order UUID, positive NGN amount, and reason.");
      return;
    }
    try {
      createRefundIdemKeyRef.current ??= `adm-wref-${newOrderId.trim()}-${Date.now()}`;
      await createRefundMutation.mutateAsync({
        orderId: newOrderId.trim(),
        amountMinor,
        eligibilityType: newEligibility,
        reason: newReason.trim(),
        idempotencyKey: createRefundIdemKeyRef.current,
      });
      createRefundIdemKeyRef.current = null;
      toast.success("Wallet refund created", "Request created and queued for approval.");
      setNewOrderId("");
      setNewAmountNaira("");
      setNewReason("");
    } catch (err) {
      toast.error("Creation failed", normalizeApiError(err).message);
    }
  };

  const handleReconcileWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawalId.trim() || withdrawalReason.trim().length < 5) {
      toast.error("Invalid input", "Enter a withdrawal UUID and at least 5 characters for reason.");
      return;
    }
    try {
      const res = await reconcileWithdrawalMutation.mutateAsync({
        withdrawalId: withdrawalId.trim(),
        reason: withdrawalReason.trim(),
      });
      toast.success("Withdrawal reconciled", `Provider status: ${res.status}`);
      setWithdrawalId("");
      setWithdrawalReason("");
    } catch (err) {
      toast.error("Reconciliation failed", normalizeApiError(err).message);
    }
  };

  const handleDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget || reason.trim().length < 5) {
      toast.error("Reason required", "Enter at least 5 characters.");
      return;
    }
    try {
      await decisionMutation.mutateAsync({
        walletRefundId: decisionTarget.refund.id,
        decision: decisionTarget.decision,
        reason: reason.trim(),
      });
      toast.success("Wallet refund updated", `Decision ${decisionTarget.decision} recorded.`);
      setDecisionTarget(null);
      setReason("");
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminWalletRefundDto>[] = [
    {
      key: "order",
      header: "Order / Customer",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">#{row.orderNumber ?? row.orderId}</p>
          <p className="text-xs text-[#64786E]">
            {row.customerName ?? row.customerUserId} · {row.eligibilityType}
          </p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (row) => (
        <span className="font-bold text-[#235347]">{formatNairaFromMinor(row.amountMinor)}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) =>
        row.status === "PENDING_APPROVAL" ? (
          <div className="flex justify-end gap-1.5">
            <Button
              size="sm"
              onClick={() => {
                setDecisionTarget({ refund: row, decision: "APPROVE" });
                setReason("");
              }}
            >
              Approve & Credit
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setDecisionTarget({ refund: row, decision: "REJECT" });
                setReason("");
              }}
            >
              Reject
            </Button>
          </div>
        ) : (
          <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Create Wallet Refund</CardTitle>
            <CardDescription>
              Initiate a customer-choice or service-recovery wallet refund for an eligible order.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateWalletRefund} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label="Order ID (UUID)" required>
                <Input
                  value={newOrderId}
                  onChange={(e) => setNewOrderId(e.target.value)}
                  placeholder="Order UUID"
                />
              </FormField>
              <FormField label="Amount (NGN)" required>
                <Input
                  type="number"
                  step="0.01"
                  value={newAmountNaira}
                  onChange={(e) => setNewAmountNaira(e.target.value)}
                  placeholder="2500"
                />
              </FormField>
              <FormField label="Eligibility">
                <Select
                  value={newEligibility}
                  onChange={(e) =>
                    setNewEligibility(
                      e.target.value as "CUSTOMER_CHOICE" | "SERVICE_RECOVERY_EXCEPTION"
                    )
                  }
                >
                  <option value="SERVICE_RECOVERY_EXCEPTION">Service Recovery Exception</option>
                  <option value="CUSTOMER_CHOICE">Customer Choice</option>
                </Select>
              </FormField>
              <FormField label="Reason" required>
                <Input
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  placeholder="Audit reason..."
                />
              </FormField>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" loading={createRefundMutation.isPending}>
                  Create Wallet Refund
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Reconcile Rider Withdrawal</CardTitle>
            <CardDescription>
              Verify a Paystack transfer and reconcile the withdrawal ledger status.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleReconcileWithdrawal} className="grid grid-cols-1 gap-3">
              <FormField label="Withdrawal ID (UUID)" required>
                <Input
                  value={withdrawalId}
                  onChange={(e) => setWithdrawalId(e.target.value)}
                  placeholder="Withdrawal UUID"
                />
              </FormField>
              <FormField label="Audit Reason" required>
                <Input
                  value={withdrawalReason}
                  onChange={(e) => setWithdrawalReason(e.target.value)}
                  placeholder="Reason for manual Paystack reconciliation..."
                />
              </FormField>
              <div className="flex justify-end">
                <Button type="submit" variant="secondary" loading={reconcileWithdrawalMutation.isPending}>
                  Reconcile Withdrawal
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {refundsQuery.isLoading ? (
        <TableSkeleton rows={5} />
      ) : refundsQuery.isError ? (
        <ErrorState
          title="Could not load wallet refunds"
          message={normalizeApiError(refundsQuery.error).message}
          onRetry={() => void refundsQuery.refetch()}
        />
      ) : (
        <DataTable
          columns={columns}
          data={refundsQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No wallet refund requests"
          emptyDescription="Customer cash-refund-to-wallet requests will appear here for approval."
        />
      )}

      <Modal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={decisionTarget ? `${decisionTarget.decision} Wallet Refund` : "Wallet Refund"}
      >
        <form onSubmit={handleDecision} className="space-y-4">
          <FormField label="Audit Reason" required>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Enter approval or rejection reason..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" type="button" onClick={() => setDecisionTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={decisionMutation.isPending}>
              Confirm
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function BonusesTab() {
  const toast = useToast();
  const bonusesQuery = useAdminBonuses({ page: 1, limit: 25 });
  const issueMutation = useIssueBonus();
  const reverseMutation = useReverseBonus();

  const [customerUserId, setCustomerUserId] = useState("");
  const [amountNaira, setAmountNaira] = useState("");
  const [grantReference, setGrantReference] = useState("");
  const [reason, setReason] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountMinor = Math.round(Number(amountNaira) * 100);
    if (!customerUserId || !Number.isFinite(amountMinor) || amountMinor <= 0 || !grantReference || !expiresAt) {
      toast.error("Invalid input", "Fill all bonus fields with valid values.");
      return;
    }
    try {
      await issueMutation.mutateAsync({
        customerUserId: customerUserId.trim(),
        amountMinor,
        reason: reason.trim(),
        fundingClassification: "PLATFORM_BONUS",
        grantReference: grantReference.trim(),
        expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString(),
        idempotencyKey: `bonus-${grantReference.trim()}-${Date.now()}`,
      });
      toast.success("Bonus issued", `Non-withdrawable bonus ${grantReference} granted.`);
      setAmountNaira("");
      setGrantReference("");
      setReason("");
    } catch (err) {
      toast.error("Bonus issuance failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminBonusGrantDto>[] = [
    {
      key: "grant",
      header: "Reference / Customer",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">{row.grantReference}</p>
          <p className="text-xs text-[#64786E]">{row.customerName ?? row.customerUserId}</p>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Issued / Remaining",
      align: "right",
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0D2621]">{formatNairaFromMinor(row.amountMinor)}</p>
          <p className="text-[#235347]">Rem: {formatNairaFromMinor(row.remainingMinor)}</p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status / Expiry",
      render: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.status} />
          <p className="text-[11px] text-[#64786E]">Exp: {formatDateTime(row.expiresAt)}</p>
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) =>
        row.status === "ACTIVE" && row.remainingMinor > 0 ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              void reverseMutation
                .mutateAsync({
                  bonusGrantId: row.id,
                  reason: "Admin reversed unused bonus grant",
                })
                .then(() => toast.success("Bonus reversed", row.grantReference))
                .catch((err) => toast.error("Reverse failed", normalizeApiError(err).message));
            }}
          >
            Reverse
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Issue Non-Withdrawable Bonus</CardTitle>
            <CardDescription>
              Recorded in CUSTOMER_BONUS ledger category. Cannot be withdrawn to a bank account.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleIssue} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField label="Customer User ID (UUID)" required>
              <Input
                value={customerUserId}
                onChange={(e) => setCustomerUserId(e.target.value)}
                placeholder="UUID"
              />
            </FormField>
            <FormField label="Amount (NGN)" required>
              <Input
                type="number"
                min="1"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value)}
              />
            </FormField>
            <FormField label="Grant Reference" required>
              <Input
                value={grantReference}
                onChange={(e) => setGrantReference(e.target.value)}
                placeholder="e.g. WELCOME-2026-01"
              />
            </FormField>
            <FormField label="Expires On" required>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </FormField>
            <FormField label="Audit Reason" required>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </FormField>
            <div className="flex items-end">
              <Button type="submit" loading={issueMutation.isPending}>
                Issue Bonus
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {bonusesQuery.isLoading ? (
        <TableSkeleton rows={5} />
      ) : (
        <DataTable
          columns={columns}
          data={bonusesQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No bonus grants yet"
          emptyDescription="Admin-issued non-withdrawable bonuses will appear here."
        />
      )}
    </div>
  );
}

export function CouponsTab() {
  const toast = useToast();
  const couponsQuery = useAdminCoupons();
  const createCoupon = useCreateCoupon();

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [amountNaira, setAmountNaira] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const discountValue = Math.round(Number(amountNaira) * 100);
    if (!code || !name || !Number.isFinite(discountValue) || discountValue <= 0 || !expiresAt) {
      toast.error("Invalid coupon", "Provide code, name, positive NGN discount, and expiry.");
      return;
    }
    try {
      await createCoupon.mutateAsync({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        discountType: "FIXED_MINOR",
        discountValue,
        minOrderSubtotalMinor: 0,
        expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString(),
      });
      toast.success("Coupon created", `Code ${code.trim().toUpperCase()} is active.`);
      setCode("");
      setName("");
      setAmountNaira("");
    } catch (err) {
      toast.error("Coupon creation failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminCouponDto>[] = [
    {
      key: "code",
      header: "Code / Name",
      render: (row) => (
        <div>
          <p className="font-mono font-bold text-[#0D2621]">{row.code}</p>
          <p className="text-xs text-[#64786E]">{row.name}</p>
        </div>
      ),
    },
    {
      key: "value",
      header: "Discount",
      render: (row) =>
        row.discountType === "FIXED_MINOR"
          ? formatNairaFromMinor(row.discountValue)
          : `${(row.discountValue / 100).toFixed(2)}%`,
    },
    {
      key: "expiry",
      header: "Expires",
      render: (row) => <span className="text-xs">{formatDateTime(row.expiresAt)}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />,
    },
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Create Platform Coupon</CardTitle>
            <CardDescription>
              Eligible coupons are restored at most once on approved refunds or qualifying
              cancellations, preserving original expiry.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <FormField label="Code" required>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="SAVE500" />
            </FormField>
            <FormField label="Name" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="₦500 Off"
              />
            </FormField>
            <FormField label="Fixed Discount (NGN)" required>
              <Input
                type="number"
                min="1"
                value={amountNaira}
                onChange={(e) => setAmountNaira(e.target.value)}
              />
            </FormField>
            <FormField label="Expires On" required>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </FormField>
            <div>
              <Button type="submit" loading={createCoupon.isPending}>
                Create Coupon
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {couponsQuery.isLoading ? (
        <TableSkeleton rows={4} />
      ) : (
        <DataTable
          columns={columns}
          data={couponsQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          emptyTitle="No coupons created"
          emptyDescription="Create a coupon above."
        />
      )}
    </div>
  );
}
