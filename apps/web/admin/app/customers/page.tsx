"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  DataTable,
  ErrorState,
  FilterBar,
  PageHeader,
  Pagination,
  SearchInput,
  StatusBadge,
  TableSkeleton,
  Tabs,
  formatDateTime,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { useAdminCustomers, useUpdateUserStatus } from "../../hooks/useAdminQueries";
import type { AdminCustomerDto, UserStatus } from "../../types/admin-portal";

export default function AdminCustomersPage() {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [actionTarget, setActionTarget] = useState<{
    customer: AdminCustomerDto;
    nextStatus: UserStatus;
  } | null>(null);

  const { data, isLoading, isError, error, refetch } = useAdminCustomers({
    ...(statusFilter !== "ALL" ? { status: statusFilter as UserStatus } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    page,
    limit: 15,
  });

  const updateUserStatus = useUpdateUserStatus();

  const handleConfirm = async (reason?: string) => {
    if (!actionTarget) return;
    try {
      await updateUserStatus.mutateAsync({
        userId: actionTarget.customer.userId,
        status: actionTarget.nextStatus,
        ...(reason ? { reason } : {}),
      });
      toast.success(
        "Customer account updated",
        `${actionTarget.customer.email} is now ${actionTarget.nextStatus}.`
      );
      setActionTarget(null);
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminCustomerDto>[] = [
    {
      key: "name",
      header: "Customer",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-[#64786E]">{row.email}</p>
        </div>
      ),
    },
    {
      key: "phone",
      header: "Phone & Verification",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#0D2621]">{row.phone}</p>
          <p className="text-[#64786E]">
            Email: {row.emailVerified ? "Verified" : "Unverified"} • Phone:{" "}
            {row.phoneVerified ? "Verified" : "Unverified"}
          </p>
        </div>
      ),
    },
    {
      key: "activity",
      header: "Orders / Addresses",
      render: (row) => (
        <span className="text-xs text-[#52665F]">
          {row.ordersCount} orders • {row.addressesCount} addresses
        </span>
      ),
    },
    {
      key: "status",
      header: "Account Status",
      render: (row) => <StatusBadge status={row.userStatus} />,
    },
    {
      key: "joined",
      header: "Joined",
      render: (row) => <span className="text-xs text-[#64786E]">{formatDateTime(row.createdAt)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) =>
        row.userStatus === "ACTIVE" ? (
          <Button
            size="sm"
            variant="danger"
            onClick={() => setActionTarget({ customer: row, nextStatus: "SUSPENDED" })}
          >
            Suspend
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            onClick={() => setActionTarget({ customer: row, nextStatus: "ACTIVE" })}
          >
            Reactivate
          </Button>
        ),
    },
  ];

  const isSuspending =
    actionTarget?.nextStatus === "SUSPENDED" || actionTarget?.nextStatus === "DEACTIVATED";

  return (
    <AdminShell>
      <PageHeader
        title="Customers Directory"
        description="Inspect customer verification state, order activity, and suspend or reactivate accounts."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Customers" }]}
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "ALL", label: "All Customers" },
            { id: "ACTIVE", label: "Active" },
            { id: "SUSPENDED", label: "Suspended" },
            { id: "DEACTIVATED", label: "Deactivated" },
          ]}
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
            placeholder="Search name, email, or phone..."
            className="w-full sm:w-96"
          />
        </FilterBar>

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <ErrorState
            title="Could not load customers"
            message={normalizeApiError(error).message}
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <DataTable
              columns={columns}
              data={data?.items ?? []}
              rowKey={(r) => r.id}
              mobileCardRender={(row) => (
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#0D2621]">
                        {`${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || "Customer"}
                      </p>
                      <p className="truncate text-xs text-[#64786E]">{row.email}</p>
                    </div>
                    <StatusBadge status={row.userStatus} />
                  </div>
                  <div className="text-xs text-[#52665F]">
                    <p>{row.phone} • {row.ordersCount} orders • {row.addressesCount} addresses</p>
                    <p className="text-[#64786E]">
                      Email: {row.emailVerified ? "Verified" : "Unverified"} • Phone:{" "}
                      {row.phoneVerified ? "Verified" : "Unverified"}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#E2EBE6] pt-2 text-xs">
                    <span className="text-[#64786E]">Joined {formatDateTime(row.createdAt)}</span>
                    {row.userStatus === "ACTIVE" ? (
                      <Button size="sm" variant="danger" onClick={() => setActionTarget({ customer: row, nextStatus: "SUSPENDED" })}>
                        Suspend
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => setActionTarget({ customer: row, nextStatus: "ACTIVE" })}>
                        Reactivate
                      </Button>
                    )}
                  </div>
                </div>
              )}
              emptyTitle="No customers matched"
              emptyDescription="Registered customer accounts will appear here."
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

      <ConfirmDialog
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        onConfirm={handleConfirm}
        title={
          actionTarget
            ? `${isSuspending ? "Suspend" : "Reactivate"} ${actionTarget.customer.firstName} ${actionTarget.customer.lastName}?`
            : "Update Customer Status"
        }
        description={
          isSuspending
            ? "Suspending revokes all active refresh tokens immediately and blocks new orders or logins."
            : "Reactivating restores customer login and ordering access."
        }
        confirmLabel={isSuspending ? "Suspend Account" : "Reactivate Account"}
        variant={isSuspending ? "danger" : "primary"}
        requireReason={Boolean(isSuspending)}
        reasonLabel="Audit Reason"
        reasonPlaceholder="Explain reason for account suspension..."
        loading={updateUserStatus.isPending}
      />
    </AdminShell>
  );
}
