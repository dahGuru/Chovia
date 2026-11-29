"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  DataTable,
  Drawer,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  StatusBadge,
  TableSkeleton,
  Tabs,
  formatDateTime,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import {
  useApproveIdentityChangeRequest,
  useIdentityChangeRequests,
  useRejectIdentityChangeRequest,
} from "../../hooks/useAdminQueries";
import type {
  AdminIdentityChangeRequestDto,
  IdentityChangeRequestStatus,
} from "../../types/admin-portal";

const FIELD_LABELS: Record<string, string> = {
  restaurantName: "Restaurant Name",
  restaurantEmail: "Restaurant Email",
  restaurantPhone: "Restaurant Phone",
  ownerName: "Owner Name",
  ownerEmail: "Owner Email",
  ownerPhone: "Owner Phone",
};

export default function AdminIdentityRequestsPage() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("PENDING");
  const [page, setPage] = useState(1);
  const [inspectTarget, setInspectTarget] = useState<AdminIdentityChangeRequestDto | null>(null);
  const [approveTarget, setApproveTarget] = useState<AdminIdentityChangeRequestDto | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminIdentityChangeRequestDto | null>(null);

  const { data, isLoading, isError, error, refetch } = useIdentityChangeRequests({
    ...(statusFilter !== "ALL" ? { status: statusFilter as IdentityChangeRequestStatus } : {}),
    page,
    limit: 15,
  });

  const approveMutation = useApproveIdentityChangeRequest();
  const rejectMutation = useRejectIdentityChangeRequest();

  const handleConfirmApprove = async (notes?: string) => {
    if (!approveTarget) return;
    try {
      await approveMutation.mutateAsync({
        requestId: approveTarget.id,
        ...(notes ? { notes } : {}),
      });
      toast.success(
        "Identity change approved",
        "Restaurant/owner identity fields have been updated and audited."
      );
      setApproveTarget(null);
      setInspectTarget(null);
    } catch (err) {
      toast.error("Approval failed", normalizeApiError(err).message);
    }
  };

  const handleConfirmReject = async (reason?: string) => {
    if (!rejectTarget || !reason) return;
    try {
      await rejectMutation.mutateAsync({
        requestId: rejectTarget.id,
        reason,
      });
      toast.success("Identity change rejected", "The restaurant owner has been notified.");
      setRejectTarget(null);
      setInspectTarget(null);
    } catch (err) {
      toast.error("Rejection failed", normalizeApiError(err).message);
    }
  };

  const renderProposedFieldsSummary = (row: AdminIdentityChangeRequestDto) => {
    const keys = Object.keys(row.proposedValues).filter(
      (k) => row.proposedValues[k] !== undefined && row.proposedValues[k] !== null
    );
    if (keys.length === 0) return "—";
    return keys.map((k) => FIELD_LABELS[k] || k).join(", ");
  };

  const columns: TableColumn<AdminIdentityChangeRequestDto>[] = [
    {
      key: "restaurant",
      header: "Restaurant & Requester",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">{row.restaurantName || row.restaurantId}</p>
          <p className="text-xs text-[#64786E]">
            Requested by {row.requestedByName || row.requestedByUserId}
          </p>
        </div>
      ),
    },
    {
      key: "fields",
      header: "Fields Requested",
      render: (row) => (
        <div className="text-xs text-[#52665F]">
          <p className="font-medium text-[#0D2621]">{renderProposedFieldsSummary(row)}</p>
          {row.reason && <p className="mt-0.5 line-clamp-1 text-[#64786E]">{row.reason}</p>}
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "createdAt",
      header: "Submitted",
      render: (row) => (
        <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {row.status === "PENDING" && (
            <>
              <Button size="sm" onClick={() => setApproveTarget(row)}>
                Approve
              </Button>
              <Button size="sm" variant="danger" onClick={() => setRejectTarget(row)}>
                Reject
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setInspectTarget(row)}>
            Review
          </Button>
        </div>
      ),
    },
  ];

  return (
    <AdminShell>
      <PageHeader
        title="Restaurant Identity Change Requests"
        description="Review owner-submitted requests to change protected store names, emails, phones, or owner contact details."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Identity Changes" }]}
      />

      <div className="space-y-4">
        <FilterBar>
          <Tabs
            items={[
              { id: "PENDING", label: "Pending Review" },
              { id: "APPROVED", label: "Approved" },
              { id: "REJECTED", label: "Rejected" },
              { id: "ALL", label: "All Requests" },
            ]}
            activeId={statusFilter}
            onChange={(id) => {
              setStatusFilter(id);
              setPage(1);
            }}
          />
        </FilterBar>

        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <ErrorState
            title="Could not load identity change requests"
            message={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={data?.items ?? []}
              rowKey={(r) => r.id}
              onRowClick={(r) => setInspectTarget(r)}
              emptyTitle="No identity change requests"
              emptyDescription="No matching owner identity change requests found."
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
        open={Boolean(inspectTarget)}
        onClose={() => setInspectTarget(null)}
        title={inspectTarget?.restaurantName || "Identity Change Request"}
        description={
          inspectTarget ? `Submitted ${formatDateTime(inspectTarget.createdAt)}` : undefined
        }
        maxWidthClass="max-w-xl"
        footer={
          inspectTarget && (
            <>
              {inspectTarget.status === "PENDING" && (
                <>
                  <Button onClick={() => setApproveTarget(inspectTarget)}>
                    Approve Request
                  </Button>
                  <Button variant="danger" onClick={() => setRejectTarget(inspectTarget)}>
                    Reject Request
                  </Button>
                </>
              )}
              <Button variant="outline" onClick={() => setInspectTarget(null)}>
                Close
              </Button>
            </>
          )
        }
      >
        {inspectTarget && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={inspectTarget.status} />
              <span className="text-xs text-[#64786E]">
                Requested by {inspectTarget.requestedByName || inspectTarget.requestedByUserId}
              </span>
            </div>

            {inspectTarget.reason && (
              <div className="rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] p-3 text-xs text-[#0D2621]">
                <strong>Owner Reason: </strong>
                {inspectTarget.reason}
              </div>
            )}

            {inspectTarget.rejectionReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <strong>Rejection Reason: </strong>
                {inspectTarget.rejectionReason}
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-[#E2EBE6]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F7F6] text-[#52665F]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Field</th>
                    <th className="px-3 py-2 font-semibold">Current Value</th>
                    <th className="px-3 py-2 font-semibold">Proposed Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2EBE6] bg-white">
                  {Object.keys(FIELD_LABELS).map((fieldKey) => {
                    const currentVal = inspectTarget.currentValues[fieldKey];
                    const proposedVal = inspectTarget.proposedValues[fieldKey];
                    const hasChange =
                      proposedVal !== undefined &&
                      proposedVal !== null &&
                      String(proposedVal) !== String(currentVal ?? "");
                    if (!hasChange && !currentVal) return null;
                    return (
                      <tr key={fieldKey} className={hasChange ? "bg-amber-50/40" : ""}>
                        <td className="px-3 py-2 font-semibold text-[#0D2621]">
                          {FIELD_LABELS[fieldKey]}
                        </td>
                        <td className="px-3 py-2 text-[#64786E]">
                          {currentVal ? String(currentVal) : "—"}
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#0D2621]">
                          {hasChange ? String(proposedVal) : "Unchanged"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        onConfirm={handleConfirmApprove}
        title="Approve Identity Change Request?"
        description="Approving applies all proposed restaurant and owner identity updates immediately and writes an audit log entry. Changing owner email or phone resets verification status so the owner must re-verify."
        confirmLabel="Approve Changes"
        variant="primary"
        loading={approveMutation.isPending}
      />

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        onConfirm={handleConfirmReject}
        title="Reject Identity Change Request?"
        description="Provide a clear reason so the restaurant owner knows why the request was declined."
        confirmLabel="Reject Request"
        variant="danger"
        requireReason
        reasonLabel="Rejection Reason"
        loading={rejectMutation.isPending}
      />
    </AdminShell>
  );
}
