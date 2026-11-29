"use client";

import { useState } from "react";
import {
  Button,
  DataTable,
  ErrorState,
  FilterBar,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatusBadge,
  TableSkeleton,
  formatDateTime,
  normalizeApiError,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { useAuditLogs } from "../../hooks/useAdminQueries";
import type { AuditLogDto } from "../../types/admin-portal";

export default function AdminAuditLogsPage() {
  const [actionFilter, setActionFilter] = useState("ALL");
  const [entityTypeFilter, setEntityTypeFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [inspectLog, setInspectLog] = useState<AuditLogDto | null>(null);

  const { data, isLoading, isError, error, refetch } = useAuditLogs({
    ...(actionFilter !== "ALL" ? { action: actionFilter } : {}),
    ...(entityTypeFilter !== "ALL" ? { entityType: entityTypeFilter } : {}),
    page,
    limit: 20,
  });

  const columns: TableColumn<AuditLogDto>[] = [
    {
      key: "action",
      header: "Action",
      render: (row) => <StatusBadge status={row.action} />,
    },
    {
      key: "entity",
      header: "Entity",
      render: (row) => (
        <div className="text-xs">
          <p className="font-bold text-[#0D2621]">{row.entityType}</p>
          <p className="font-mono text-[#64786E]">{row.entityId || "—"}</p>
        </div>
      ),
    },
    {
      key: "actor",
      header: "Actor",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#0D2621]">{row.actorName || "System"}</p>
          {row.actorUserId && <p className="font-mono text-[#64786E]">{row.actorUserId.slice(0, 8)}</p>}
        </div>
      ),
    },
    {
      key: "time",
      header: "Timestamp",
      render: (row) => <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: "inspect",
      header: "Details",
      align: "right",
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setInspectLog(row)}>
          Payload
        </Button>
      ),
    },
  ];

  return (
    <AdminShell>
      <PageHeader
        title="Audit Logs"
        description="Immutable security, approval, suspension, cancellation, and refund ledger."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Audit Logs" }]}
      />

      <div className="space-y-4">
        <FilterBar>
          <Select
            aria-label="Filter by audit action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Actions", value: "ALL" },
              { label: "APPROVE", value: "APPROVE" },
              { label: "REJECT", value: "REJECT" },
              { label: "SUSPEND", value: "SUSPEND" },
              { label: "UNSUSPEND", value: "UNSUSPEND" },
              { label: "CREATE", value: "CREATE" },
              { label: "UPDATE", value: "UPDATE" },
              { label: "CANCEL", value: "CANCEL" },
              { label: "REFUND", value: "REFUND" },
            ]}
            className="w-full sm:w-52"
          />

          <Select
            aria-label="Filter by entity type"
            value={entityTypeFilter}
            onChange={(e) => {
              setEntityTypeFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { label: "All Entities", value: "ALL" },
              { label: "Restaurant", value: "Restaurant" },
              { label: "RiderProfile", value: "RiderProfile" },
              { label: "RIDER_KYC_APPLICATION", value: "RIDER_KYC_APPLICATION" },
              { label: "User", value: "User" },
              { label: "Order", value: "Order" },
              { label: "CuisineCategory", value: "CuisineCategory" },
              { label: "GlobalCategory", value: "GlobalCategory" },
            ]}
            className="w-full sm:w-60"
          />
        </FilterBar>

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <ErrorState
            title="Could not load audit logs"
            message={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={data?.items ?? []}
              rowKey={(r) => r.id}
              onRowClick={(r) => setInspectLog(r)}
              mobileCardRender={(row) => (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={row.action} />
                    <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>
                  </div>
                  <div className="text-xs">
                    <p className="font-bold text-[#0D2621]">{row.entityType}</p>
                    <p className="break-all font-mono text-[#64786E]">{row.entityId || "—"}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[#E2EBE6] pt-2 text-xs">
                    <span className="truncate font-medium text-[#52665F]">
                      {row.actorName || "System"}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectLog(row);
                      }}
                    >
                      Payload
                    </Button>
                  </div>
                </div>
              )}
              emptyTitle="No audit logs found"
              emptyDescription="Administrative and financial audit entries will appear here."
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

      <Modal
        open={Boolean(inspectLog)}
        onClose={() => setInspectLog(null)}
        title={inspectLog ? `Audit Event: ${inspectLog.action} (${inspectLog.entityType})` : "Audit Event"}
        description={inspectLog ? formatDateTime(inspectLog.createdAt) : undefined}
        maxWidthClass="max-w-2xl"
        footer={
          <Button variant="outline" onClick={() => setInspectLog(null)}>
            Close
          </Button>
        }
      >
        {inspectLog && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E2EBE6] p-3.5 space-y-1">
              <p>
                <strong>Actor:</strong> {inspectLog.actorName || "System"} (
                {inspectLog.actorUserId || "n/a"})
              </p>
              <p>
                <strong>Entity ID:</strong> {inspectLog.entityId || "n/a"}
              </p>
            </div>
            {inspectLog.before !== undefined && inspectLog.before !== null && (
              <div>
                <p className="mb-1 font-semibold text-[#52665F]">Before</p>
                <pre className="overflow-x-auto rounded-xl bg-[#F5F7F6] p-3 font-mono text-[11px] text-[#0D2621]">
                  {JSON.stringify(inspectLog.before, null, 2)}
                </pre>
              </div>
            )}
            {inspectLog.after !== undefined && inspectLog.after !== null && (
              <div>
                <p className="mb-1 font-semibold text-[#52665F]">After</p>
                <pre className="overflow-x-auto rounded-xl bg-[#F5F7F6] p-3 font-mono text-[11px] text-[#0D2621]">
                  {JSON.stringify(inspectLog.after, null, 2)}
                </pre>
              </div>
            )}
            {inspectLog.metadata !== undefined && inspectLog.metadata !== null && (
              <div>
                <p className="mb-1 font-semibold text-[#52665F]">Metadata</p>
                <pre className="overflow-x-auto rounded-xl bg-[#F5F7F6] p-3 font-mono text-[11px] text-[#0D2621]">
                  {JSON.stringify(inspectLog.metadata, null, 2)}
                </pre>
              </div>
            )}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
}
