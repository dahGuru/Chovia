"use client";

import { useEffect, useState } from "react";
import type { MapClientConfig } from "@chovia/types";
import {
  Button,
  ChoviaMap,
  ConfirmDialog,
  DataTable,
  Drawer,
  ErrorState,
  FilterBar,
  ImagePreview,
  KeyValueList,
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
import { locationService } from "../../services/locationService";
import {
  useAdminRestaurants,
  useUpdateRestaurantStatus,
} from "../../hooks/useAdminQueries";
import type { AdminRestaurantDto, RestaurantStatus } from "../../types/admin-portal";

export default function AdminRestaurantsPage() {
  const toast = useToast();
  const [statusTab, setStatusTab] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [inspectTarget, setInspectTarget] = useState<AdminRestaurantDto | null>(null);
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    restaurant: AdminRestaurantDto;
    nextStatus: RestaurantStatus;
  } | null>(null);

  useEffect(() => {
    void locationService
      .getMapConfig()
      .then(setMapConfig)
      .catch(() => undefined);
  }, []);

  const { data, isLoading, isError, error, refetch } = useAdminRestaurants({
    ...(statusTab !== "ALL" ? { status: statusTab as RestaurantStatus } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    page,
    limit: 15,
  });

  const updateStatus = useUpdateRestaurantStatus();

  const handleConfirmAction = async (reason?: string) => {
    if (!actionTarget) return;
    try {
      await updateStatus.mutateAsync({
        restaurantId: actionTarget.restaurant.id,
        status: actionTarget.nextStatus,
        ...(reason ? { reason } : {}),
      });
      toast.success(
        "Restaurant updated",
        `${actionTarget.restaurant.name} is now ${actionTarget.nextStatus}.`
      );
      setActionTarget(null);
      if (inspectTarget?.id === actionTarget.restaurant.id) {
        setInspectTarget(null);
      }
    } catch (err) {
      toast.error("Action failed", normalizeApiError(err).message);
    }
  };

  const columns: TableColumn<AdminRestaurantDto>[] = [
    {
      key: "name",
      header: "Restaurant",
      render: (row) => (
        <div className="flex items-center gap-3">
          <ImagePreview src={row.logoUrl} alt={row.name} className="h-10 w-10 shrink-0" emptyLabel="Logo" />
          <div>
            <p className="font-bold text-[#0D2621]">{row.name}</p>
            <p className="text-xs text-[#64786E] truncate max-w-[220px]">{row.address}</p>
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Owner & Contact",
      className: "hidden lg:table-cell",
      render: (row) => (
        <div className="text-xs">
          <p className="font-semibold text-[#0D2621]">
            {row.owner?.name ? `Owner: ${row.owner.name}` : row.phone}
          </p>
          <p className="text-[#64786E]">{row.owner?.email || row.email || row.phone}</p>
        </div>
      ),
    },
    {
      key: "activity",
      header: "Orders / Staff",
      className: "hidden md:table-cell",
      render: (row) => (
        <span className="text-xs text-[#52665F]">
          {row.ordersCount} orders • {row.staffCount} staff
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={row.status} />
          <StatusBadge status={row.availability} />
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
          {row.status === "PENDING_APPROVAL" && (
            <>
              <Button
                size="sm"
                onClick={() => setActionTarget({ restaurant: row, nextStatus: "ACTIVE" })}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActionTarget({ restaurant: row, nextStatus: "REJECTED" })}
              >
                Reject
              </Button>
            </>
          )}
          {row.status === "ACTIVE" && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setActionTarget({ restaurant: row, nextStatus: "SUSPENDED" })}
            >
              Suspend
            </Button>
          )}
          {(row.status === "SUSPENDED" || row.status === "REJECTED") && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActionTarget({ restaurant: row, nextStatus: "ACTIVE" })}
            >
              Activate
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setInspectTarget(row)}>
            Inspect
          </Button>
        </div>
      ),
    },
  ];

  const requiresReason =
    actionTarget?.nextStatus === "REJECTED" || actionTarget?.nextStatus === "SUSPENDED";

  return (
    <AdminShell>
      <PageHeader
        title="Restaurants & Approvals"
        description="Review onboarding applications, inspect restaurant profiles, approve active partners, or suspend non-compliant stores."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Restaurants" }]}
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "ALL", label: "All" },
            { id: "PENDING_APPROVAL", label: "Pending Approval" },
            { id: "ACTIVE", label: "Active" },
            { id: "REJECTED", label: "Rejected" },
            { id: "SUSPENDED", label: "Suspended" },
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
            placeholder="Search name, phone, or email..."
            className="w-full sm:w-96"
          />
        </FilterBar>

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <ErrorState
            title="Could not load restaurants"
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
              mobileCardRender={(row) => (
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <ImagePreview src={row.logoUrl} alt={row.name} className="h-11 w-11 shrink-0" emptyLabel="Logo" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-[#0D2621]">{row.name}</p>
                      <p className="truncate text-xs text-[#64786E]">{row.address}</p>
                      <p className="mt-0.5 text-xs text-[#52665F]">{row.phone}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={row.status} />
                    <StatusBadge status={row.availability} />
                    <span className="text-xs text-[#64786E]">
                      {row.ordersCount} orders • {row.staffCount} staff
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E2EBE6] pt-2.5" onClick={(e) => e.stopPropagation()}>
                    {row.status === "PENDING_APPROVAL" && (
                      <>
                        <Button size="sm" onClick={() => setActionTarget({ restaurant: row, nextStatus: "ACTIVE" })}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setActionTarget({ restaurant: row, nextStatus: "REJECTED" })}>
                          Reject
                        </Button>
                      </>
                    )}
                    {row.status === "ACTIVE" && (
                      <Button size="sm" variant="danger" onClick={() => setActionTarget({ restaurant: row, nextStatus: "SUSPENDED" })}>
                        Suspend
                      </Button>
                    )}
                    {(row.status === "SUSPENDED" || row.status === "REJECTED") && (
                      <Button size="sm" variant="outline" onClick={() => setActionTarget({ restaurant: row, nextStatus: "ACTIVE" })}>
                        Activate
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setInspectTarget(row)}>
                      Inspect
                    </Button>
                  </div>
                </div>
              )}
              emptyTitle="No restaurants found"
              emptyDescription="Adjust filters or wait for new restaurant applications."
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
        title={inspectTarget?.name ?? "Restaurant Detail"}
        description={inspectTarget ? `Created ${formatDateTime(inspectTarget.createdAt)}` : undefined}
        maxWidthClass="max-w-xl"
        footer={
          inspectTarget && (
            <>
              {inspectTarget.status !== "ACTIVE" && (
                <Button
                  onClick={() =>
                    setActionTarget({ restaurant: inspectTarget, nextStatus: "ACTIVE" })
                  }
                >
                  Approve / Activate
                </Button>
              )}
              {inspectTarget.status === "PENDING_APPROVAL" && (
                <Button
                  variant="danger"
                  onClick={() =>
                    setActionTarget({ restaurant: inspectTarget, nextStatus: "REJECTED" })
                  }
                >
                  Reject
                </Button>
              )}
              {inspectTarget.status === "ACTIVE" && (
                <Button
                  variant="danger"
                  onClick={() =>
                    setActionTarget({ restaurant: inspectTarget, nextStatus: "SUSPENDED" })
                  }
                >
                  Suspend
                </Button>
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <ImagePreview src={inspectTarget.logoUrl} alt="Logo" className="h-28" emptyLabel="No logo" />
              <ImagePreview
                src={inspectTarget.coverImageUrl}
                alt="Cover"
                className="h-28 sm:col-span-2"
                emptyLabel="No cover image"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={inspectTarget.status} />
              <StatusBadge status={inspectTarget.availability} />
              {inspectTarget.cuisines.map((c) => (
                <span key={c} className="rounded-full border border-[#E2EBE6] bg-[#F8FAF9] px-2.5 py-0.5 text-xs font-medium text-[#52665F]">
                  {c}
                </span>
              ))}
            </div>

            {inspectTarget.rejectionReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <strong>Rejection Reason: </strong>
                {inspectTarget.rejectionReason}
              </div>
            )}

            <ChoviaMap
              config={mapConfig}
              center={{ latitude: inspectTarget.latitude, longitude: inspectTarget.longitude }}
              markers={[
                {
                  id: inspectTarget.id,
                  latitude: inspectTarget.latitude,
                  longitude: inspectTarget.longitude,
                  title: inspectTarget.name,
                  subtitle: inspectTarget.address,
                  kind: "restaurant",
                },
              ]}
              interactive={false}
              heightClassName="h-44"
              ariaLabel={`${inspectTarget.name} location map`}
            />

            <KeyValueList
              items={[
                { label: "Owner Name", value: inspectTarget.owner?.name ?? "—" },
                { label: "Owner Email", value: inspectTarget.owner?.email ?? "—" },
                { label: "Owner Phone", value: inspectTarget.owner?.phone ?? "—" },
                { label: "Address", value: inspectTarget.address },
                { label: "Phone", value: inspectTarget.phone },
                {
                  label: "Coordinates",
                  value: `${inspectTarget.latitude.toFixed(5)}, ${inspectTarget.longitude.toFixed(5)}`,
                  mono: true,
                },
                { label: "Max Delivery Radius", value: `${inspectTarget.maxDeliveryDistanceKm} km` },
                { label: "Active Staff", value: inspectTarget.staffCount, mono: true },
                { label: "Total Orders", value: inspectTarget.ordersCount, mono: true },
              ]}
            />

            {inspectTarget.description && (
              <p className="rounded-xl bg-[#F8FAF9] p-3.5 text-xs leading-relaxed text-[#52665F]">
                {inspectTarget.description}
              </p>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        onConfirm={handleConfirmAction}
        title={
          actionTarget
            ? `Set "${actionTarget.restaurant.name}" to ${actionTarget.nextStatus}?`
            : "Update Restaurant Status"
        }
        description={
          requiresReason
            ? "This status change immediately restricts storefront ordering and notifies active restaurant staff. An audit log entry will be recorded."
            : "Approving activates this storefront on CHOVIA, sets availability OPEN, and notifies active restaurant staff."
        }
        confirmLabel={`Confirm ${actionTarget?.nextStatus ?? ""}`}
        variant={requiresReason ? "danger" : "primary"}
        requireReason={Boolean(requiresReason)}
        reasonLabel="Audit Reason"
        reasonPlaceholder="Explain reason for rejection or suspension..."
        loading={updateStatus.isPending}
      />
    </AdminShell>
  );
}
