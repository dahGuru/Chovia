"use client";

import { useEffect, useRef, useState } from "react";
import type { MapClientConfig, MapMarker } from "@chovia/types";
import {
  AlertIcon,
  Button,
  ChoviaMap,
  ConfirmDialog,
  DataTable,
  Drawer,
  ErrorState,
  ExternalLinkIcon,
  FilterBar,
  FormField,
  KeyValueList,
  LoadingSpinner,
  PageHeader,
  Pagination,
  SearchInput,
  SkeletonBlock,
  StatusBadge,
  TableSkeleton,
  Tabs,
  Textarea,
  cn,
  formatDateTime,
  normalizeApiError,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { locationService } from "../../services/locationService";
import {
  useAdminRiders,
  useKycApplicationDetail,
  useKycApplications,
  useKycMutations,
  useUpdateRiderStatus,
} from "../../hooks/useAdminQueries";
import type {
  AdminRiderDto,
  RiderDocumentDto,
  RiderKycApplicationDto,
  RiderKycStatus,
  RiderStatus,
} from "../../types/admin-portal";

function KycImagePreview({ doc }: { doc: RiderDocumentDto }) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    setStatus("loading");
    const img = imgRef.current;
    if (img && img.complete) {
      setStatus(img.naturalWidth > 0 ? "loaded" : "error");
    }
  }, [doc.signedAccessUrl]);

  if (status === "error") {
    return (
      <div
        role="status"
        className="flex h-44 flex-col items-center justify-center gap-2 bg-[#F8FAF9] px-4 text-center"
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <AlertIcon size={17} />
        </div>
        <p className="text-xs font-bold text-[#0D2621]">Inline preview could not load</p>
        <p className="text-[11px] leading-relaxed text-[#52665F]">
          Use Open Full above or below to view the authenticated document directly.
        </p>
        <a
          href={doc.signedAccessUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFD9] bg-white px-3 py-1 text-xs font-semibold text-[#0D2621] transition-colors hover:bg-[#F5F7F6]"
        >
          <span>Open Full</span>
          <ExternalLinkIcon size={12} />
        </a>
      </div>
    );
  }

  return (
    <div className="relative h-44 w-full bg-[#F8FAF9]">
      {status === "loading" && (
        <div
          aria-label={`Loading ${doc.documentType} preview`}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#F8FAF9] px-4"
        >
          <SkeletonBlock className="h-24 w-36 rounded-xl" />
          <span className="text-[11px] font-medium text-[#64786E]">
            Loading authenticated preview...
          </span>
        </div>
      )}
      <img
        ref={imgRef}
        src={doc.signedAccessUrl}
        alt={doc.documentType}
        onLoad={() => setStatus("loaded")}
        onError={() => setStatus("error")}
        className={cn(
          "h-44 w-full bg-white object-cover transition-opacity duration-200",
          status === "loaded" ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}

export default function AdminRidersPage() {
  const toast = useToast();
  const [sectionTab, setSectionTab] = useState<"KYC" | "RIDERS">("KYC");
  const [mapConfig, setMapConfig] = useState<MapClientConfig | null>(null);

  useEffect(() => {
    void locationService
      .getMapConfig()
      .then(setMapConfig)
      .catch(() => undefined);
  }, []);

  // KYC queue state
  const [kycStatusFilter, setKycStatusFilter] = useState<string>("UNDER_REVIEW");
  const [kycPage, setKycPage] = useState(1);
  const [selectedKycId, setSelectedKycId] = useState<string | null>(null);
  const [approveNotes, setApproveNotes] = useState("");
  const [rejectKycTarget, setRejectKycTarget] = useState<RiderKycApplicationDto | null>(null);

  // All riders state
  const [riderStatusFilter, setRiderStatusFilter] = useState<string>("ALL");
  const [riderSearch, setRiderSearch] = useState("");
  const [riderPage, setRiderPage] = useState(1);
  const [riderActionTarget, setRiderActionTarget] = useState<{
    rider: AdminRiderDto;
    nextStatus: RiderStatus;
  } | null>(null);

  const kycListQuery = useKycApplications({
    ...(kycStatusFilter !== "ALL" ? { status: kycStatusFilter as RiderKycStatus } : {}),
    page: kycPage,
    limit: 15,
  });
  const kycDetailQuery = useKycApplicationDetail(selectedKycId);
  const kycMutations = useKycMutations();

  const ridersListQuery = useAdminRiders({
    ...(riderStatusFilter !== "ALL" ? { status: riderStatusFilter as RiderStatus } : {}),
    ...(riderSearch.trim() ? { search: riderSearch.trim() } : {}),
    page: riderPage,
    limit: 15,
  });
  const updateRiderStatus = useUpdateRiderStatus();

  const handleApproveKyc = async () => {
    if (!kycDetailQuery.data) return;
    try {
      await kycMutations.approve.mutateAsync({
        id: kycDetailQuery.data.id,
        ...(approveNotes.trim() ? { notes: approveNotes.trim() } : {}),
      });
      toast.success("KYC approved", "Rider profile activated and notified.");
      setSelectedKycId(null);
      setApproveNotes("");
    } catch (err) {
      toast.error("Approval failed", normalizeApiError(err).message);
    }
  };

  const handleRejectKyc = async (reason?: string) => {
    if (!rejectKycTarget || !reason) return;
    try {
      await kycMutations.reject.mutateAsync({
        id: rejectKycTarget.id,
        reason,
      });
      toast.success("KYC rejected", `${rejectKycTarget.firstName} ${rejectKycTarget.lastName} notified.`);
      setRejectKycTarget(null);
      if (selectedKycId === rejectKycTarget.id) setSelectedKycId(null);
    } catch (err) {
      toast.error("Rejection failed", normalizeApiError(err).message);
    }
  };

  const handleConfirmRiderStatus = async (reason?: string) => {
    if (!riderActionTarget) return;
    try {
      await updateRiderStatus.mutateAsync({
        riderId: riderActionTarget.rider.id,
        status: riderActionTarget.nextStatus,
        ...(reason ? { reason } : {}),
      });
      toast.success(
        "Rider status updated",
        `${riderActionTarget.rider.firstName} ${riderActionTarget.rider.lastName} is now ${riderActionTarget.nextStatus}.`
      );
      setRiderActionTarget(null);
    } catch (err) {
      toast.error("Rider status update failed", normalizeApiError(err).message);
    }
  };

  const kycColumns: TableColumn<RiderKycApplicationDto>[] = [
    {
      key: "applicant",
      header: "Applicant",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-[#64786E]">{row.email || row.phone}</p>
        </div>
      ),
    },
    {
      key: "vehicle",
      header: "Vehicle & City",
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-[#0D2621]">
            {row.vehicleType} {row.vehiclePlateNumber ? `(${row.vehiclePlateNumber})` : ""}
          </p>
          <p className="text-[#64786E]">{row.operatingCity}</p>
        </div>
      ),
    },
    {
      key: "identity",
      header: "ID & Payout",
      render: (row) => (
        <div className="text-xs text-[#52665F]">
          <p>
            {row.governmentIdType}: {row.governmentIdMasked}
          </p>
          <p>
            {row.bankName} • {row.bankAccountMasked}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "KYC Status",
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      header: "Review",
      align: "right",
      render: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedKycId(row.id)}>
          Inspect Docs ({row.documents.length})
        </Button>
      ),
    },
  ];

  const riderColumns: TableColumn<AdminRiderDto>[] = [
    {
      key: "name",
      header: "Rider",
      render: (row) => (
        <div>
          <p className="font-bold text-[#0D2621]">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-[#64786E]">
            {row.email} • {row.phone}
          </p>
        </div>
      ),
    },
    {
      key: "vehicle",
      header: "City & Vehicle",
      render: (row) => (
        <div className="text-xs text-[#52665F]">
          <p>{row.operatingCity || "—"}</p>
          <p>
            {row.vehicleType || "—"} {row.vehiclePlateNumber ? `(${row.vehiclePlateNumber})` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Profile / KYC",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge status={row.status} />
          {row.kycStatus && <StatusBadge status={row.kycStatus} />}
        </div>
      ),
    },
    {
      key: "online",
      header: "Availability",
      render: (row) => (
        <span className="text-xs font-medium text-[#52665F]">
          {row.isOnline ? (row.isAvailable ? "Online (Available)" : "On Delivery") : "Offline"} •{" "}
          {row.deliveriesCount} trips
        </span>
      ),
    },
    {
      key: "location",
      header: "Live GPS Location",
      render: (row) => {
        if (typeof row.lastLatitude !== "number" || typeof row.lastLongitude !== "number") {
          return <span className="text-xs text-[#64786E]">No GPS recorded</span>;
        }
        const updatedMs = row.lastLocationUpdatedAt ? Date.parse(row.lastLocationUpdatedAt) : NaN;
        const isStale = Number.isFinite(updatedMs) ? Date.now() - updatedMs > 120_000 : false;
        const mapsUrl = `https://www.google.com/maps?q=${row.lastLatitude},${row.lastLongitude}`;
        return (
          <div className="text-xs text-[#52665F]">
            <p className="font-mono text-[11px] text-[#111827]">
              {row.lastLatitude.toFixed(5)}, {row.lastLongitude.toFixed(5)}
            </p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className={isStale ? "text-amber-700" : "text-emerald-700"}>
                {row.lastLocationUpdatedAt
                  ? `${isStale ? "Stale • " : ""}${formatDateTime(row.lastLocationUpdatedAt)}`
                  : "Timestamp unavailable"}
              </span>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-[#047857] underline"
              >
                Map
              </a>
            </div>
          </div>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (row) => (
        <div className="flex items-center justify-end gap-2">
          {row.kycApplicationId && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedKycId(row.kycApplicationId)}
            >
              KYC
            </Button>
          )}
          {row.status === "ACTIVE" ? (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setRiderActionTarget({ rider: row, nextStatus: "SUSPENDED" })}
            >
              Suspend
            </Button>
          ) : row.kycStatus === "APPROVED" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setRiderActionTarget({ rider: row, nextStatus: "ACTIVE" })}
            >
              Activate
            </Button>
          ) : (
            <span className="text-xs text-[#64786E]">Needs KYC</span>
          )}
        </div>
      ),
    },
  ];

  const kycDetail = kycDetailQuery.data;

  return (
    <AdminShell>
      <PageHeader
        title="Riders & KYC Verification"
        description="Inspect confidential rider documents via signed short-lived URLs, approve KYC onboarding, or suspend riders."
        breadcrumbs={[{ label: "Overview", href: "/" }, { label: "Riders & KYC" }]}
      />

      <div className="space-y-4">
        <Tabs
          items={[
            { id: "KYC", label: "KYC Applications" },
            { id: "RIDERS", label: "All Riders Directory" },
          ]}
          activeId={sectionTab}
          onChange={(id) => setSectionTab(id as "KYC" | "RIDERS")}
        />

        {sectionTab === "KYC" ? (
          <div className="space-y-4">
            <Tabs
              items={[
                { id: "UNDER_REVIEW", label: "Under Review" },
                { id: "PENDING", label: "Pending" },
                { id: "APPROVED", label: "Approved" },
                { id: "REJECTED", label: "Rejected" },
                { id: "ALL", label: "All Applications" },
              ]}
              activeId={kycStatusFilter}
              onChange={(id) => {
                setKycStatusFilter(id);
                setKycPage(1);
              }}
            />

            {kycListQuery.isLoading ? (
              <TableSkeleton rows={5} />
            ) : kycListQuery.isError ? (
              <ErrorState
                title="Could not load KYC applications"
                message={normalizeApiError(kycListQuery.error).message}
                onRetry={() => void kycListQuery.refetch()}
              />
            ) : (
              <>
                {(() => {
                  const ridersWithCoords = (ridersListQuery.data?.items ?? []).filter(
                    (r): r is AdminRiderDto & { lastLatitude: number; lastLongitude: number } =>
                      typeof r.lastLatitude === "number" && typeof r.lastLongitude === "number"
                  );
                  if (ridersWithCoords.length === 0) return null;
                  const nowMs = Date.now();
                  const staleThresholdMs = 2 * 60 * 1000;
                  let staleCount = 0;
                  const riderMarkers: MapMarker[] = ridersWithCoords.map((r) => {
                    const updatedAtMs = r.lastLocationUpdatedAt
                      ? new Date(r.lastLocationUpdatedAt).getTime()
                      : 0;
                    const isStale = !updatedAtMs || nowMs - updatedAtMs > staleThresholdMs;
                    if (isStale) staleCount += 1;
                    return {
                      id: r.id,
                      latitude: r.lastLatitude,
                      longitude: r.lastLongitude,
                      title: `${r.firstName} ${r.lastName}`,
                      subtitle: `${r.isOnline ? "Online" : "Offline"} • ${
                        isStale ? "Signal stale" : "Live GPS"
                      } • ${r.operatingCity ?? "Nigeria"}`,
                      kind: "rider",
                    };
                  });
                  const first = ridersWithCoords[0]!;
                  return (
                    <div className="space-y-1.5 rounded-xl border border-[#E2EBE6] bg-white p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-[#0D2621]">
                          Rider GPS Locations ({ridersWithCoords.length} tracked)
                        </p>
                        {staleCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            {staleCount} stale signal{staleCount === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                      <ChoviaMap
                        config={mapConfig}
                        center={{ latitude: first.lastLatitude, longitude: first.lastLongitude }}
                        zoom={12}
                        markers={riderMarkers}
                        heightClassName="h-56"
                        ariaLabel="Admin rider tracking map"
                      />
                    </div>
                  );
                })()}
                <DataTable
                  columns={kycColumns}
                  data={kycListQuery.data?.items ?? []}
                  rowKey={(r) => r.id}
                  onRowClick={(r) => setSelectedKycId(r.id)}
                  mobileCardRender={(row) => (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-[#0D2621]">
                            {row.firstName} {row.lastName}
                          </p>
                          <p className="text-xs text-[#64786E]">{row.phone} • {row.operatingCity}</p>
                        </div>
                        <StatusBadge status={row.status} />
                      </div>
                      <div className="text-xs text-[#52665F]">
                        <p>{row.vehicleType} {row.vehiclePlateNumber ? `(${row.vehiclePlateNumber})` : ""}</p>
                        <p>{row.governmentIdType}: {row.governmentIdMasked} • {row.bankName}</p>
                      </div>
                      <div className="flex items-center justify-between border-t border-[#E2EBE6] pt-2">
                        <span className="text-xs text-[#64786E]">{row.documents.length} document(s)</span>
                        <Button size="sm" variant="outline" onClick={() => setSelectedKycId(row.id)}>
                          Inspect Docs
                        </Button>
                      </div>
                    </div>
                  )}
                  emptyTitle="No KYC applications in this queue"
                  emptyDescription="Submitted rider applications will appear here."
                />
                {kycListQuery.data && (
                  <Pagination
                    page={kycListQuery.data.page}
                    limit={kycListQuery.data.limit}
                    totalPages={kycListQuery.data.totalPages}
                    total={kycListQuery.data.total}
                    onPageChange={setKycPage}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs
              items={[
                { id: "ALL", label: "All Riders" },
                { id: "ACTIVE", label: "Active" },
                { id: "PENDING", label: "Pending" },
                { id: "SUSPENDED", label: "Suspended" },
              ]}
              activeId={riderStatusFilter}
              onChange={(id) => {
                setRiderStatusFilter(id);
                setRiderPage(1);
              }}
            />

            <FilterBar>
              <SearchInput
                value={riderSearch}
                onChange={(val) => {
                  setRiderSearch(val);
                  setRiderPage(1);
                }}
                placeholder="Search rider name, email, phone, or city..."
                className="w-full sm:w-96"
              />
            </FilterBar>

            {ridersListQuery.isLoading ? (
              <TableSkeleton rows={5} />
            ) : ridersListQuery.isError ? (
              <ErrorState
                title="Could not load riders"
                message={normalizeApiError(ridersListQuery.error).message}
                onRetry={() => void ridersListQuery.refetch()}
              />
            ) : (
              <>
                {(() => {
                  const ridersWithCoords = (ridersListQuery.data?.items ?? []).filter(
                    (r): r is AdminRiderDto & { lastLatitude: number; lastLongitude: number } =>
                      typeof r.lastLatitude === "number" && typeof r.lastLongitude === "number"
                  );
                  if (ridersWithCoords.length === 0) return null;
                  const nowMs = Date.now();
                  const staleThresholdMs = 2 * 60 * 1000;
                  let staleCount = 0;
                  const riderMarkers: MapMarker[] = ridersWithCoords.map((r) => {
                    const updatedAtMs = r.lastLocationUpdatedAt
                      ? new Date(r.lastLocationUpdatedAt).getTime()
                      : 0;
                    const isStale = !updatedAtMs || nowMs - updatedAtMs > staleThresholdMs;
                    if (isStale) staleCount += 1;
                    return {
                      id: r.id,
                      latitude: r.lastLatitude,
                      longitude: r.lastLongitude,
                      title: `${r.firstName} ${r.lastName}`,
                      subtitle: `${r.isOnline ? "Online" : "Offline"} • ${
                        isStale ? "Signal stale" : "Live GPS"
                      } • ${r.operatingCity ?? "Nigeria"}`,
                      kind: "rider",
                    };
                  });
                  const first = ridersWithCoords[0]!;
                  return (
                    <div className="space-y-1.5 rounded-xl border border-[#E2EBE6] bg-white p-3">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-[#0D2621]">
                          Rider GPS Locations ({ridersWithCoords.length} tracked)
                        </p>
                        {staleCount > 0 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            {staleCount} stale signal{staleCount === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                      <ChoviaMap
                        config={mapConfig}
                        center={{ latitude: first.lastLatitude, longitude: first.lastLongitude }}
                        zoom={12}
                        markers={riderMarkers}
                        heightClassName="h-56"
                        ariaLabel="Admin rider tracking map"
                      />
                    </div>
                  );
                })()}
                <DataTable
                  columns={riderColumns}
                  data={ridersListQuery.data?.items ?? []}
                  rowKey={(r) => r.id}
                  mobileCardRender={(row) => (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#0D2621]">
                            {row.firstName} {row.lastName}
                          </p>
                          <p className="truncate text-xs text-[#64786E]">{row.email} • {row.phone}</p>
                        </div>
                        <StatusBadge status={row.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#52665F]">
                        {row.kycStatus && <StatusBadge status={row.kycStatus} />}
                        <span>{row.operatingCity || "—"}</span>
                        <span>• {row.deliveriesCount} trips</span>
                      </div>
                      <div className="flex items-center justify-end gap-2 border-t border-[#E2EBE6] pt-2">
                        {row.kycApplicationId && (
                          <Button size="sm" variant="outline" onClick={() => setSelectedKycId(row.kycApplicationId)}>
                            KYC
                          </Button>
                        )}
                        {row.status === "ACTIVE" ? (
                          <Button size="sm" variant="danger" onClick={() => setRiderActionTarget({ rider: row, nextStatus: "SUSPENDED" })}>
                            Suspend
                          </Button>
                        ) : row.kycStatus === "APPROVED" ? (
                          <Button size="sm" variant="outline" onClick={() => setRiderActionTarget({ rider: row, nextStatus: "ACTIVE" })}>
                            Activate
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )}
                  emptyTitle="No riders matched"
                  emptyDescription="Adjust filters or search criteria."
                />
                {ridersListQuery.data && (
                  <Pagination
                    page={ridersListQuery.data.page}
                    limit={ridersListQuery.data.limit}
                    totalPages={ridersListQuery.data.totalPages}
                    total={ridersListQuery.data.total}
                    onPageChange={setRiderPage}
                  />
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* KYC Inspection Modal */}
      <Drawer
        open={Boolean(selectedKycId)}
        onClose={() => {
          setSelectedKycId(null);
          setApproveNotes("");
        }}
        title={
          kycDetail
            ? `KYC Review: ${kycDetail.firstName} ${kycDetail.lastName}`
            : "KYC Application"
        }
        description={kycDetail ? `Submitted ${formatDateTime(kycDetail.submittedAt)}` : undefined}
        maxWidthClass="max-w-2xl"
        footer={
          kycDetail && (
            <>
              {kycDetail.status !== "REJECTED" && (
                <Button variant="danger" onClick={() => setRejectKycTarget(kycDetail)}>
                  Reject KYC
                </Button>
              )}
              {kycDetail.status !== "APPROVED" && (
                <Button loading={kycMutations.approve.isPending} onClick={() => void handleApproveKyc()}>
                  Approve & Activate Rider
                </Button>
              )}
              <Button variant="outline" onClick={() => setSelectedKycId(null)}>
                Close
              </Button>
            </>
          )
        }
      >
        {kycDetailQuery.isLoading || !kycDetail ? (
          <LoadingSpinner label="Generating signed Cloudinary URLs & loading application..." />
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E2EBE6] bg-[#F8FAF9] p-3">
              <StatusBadge status={kycDetail.status} />
              <StatusBadge status={kycDetail.riderStatus} />
              <span className="text-xs font-semibold text-[#52665F]">{kycDetail.operatingCity}</span>
            </div>

            {kycDetail.rejectionReason && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                <strong>Rejection Reason: </strong>
                {kycDetail.rejectionReason}
              </div>
            )}

            <KeyValueList
              items={[
                { label: "Phone", value: kycDetail.phone, mono: true },
                { label: "Email", value: kycDetail.email || "—" },
                {
                  label: "Vehicle",
                  value: `${kycDetail.vehicleType} ${kycDetail.vehiclePlateNumber || ""}`.trim(),
                },
                {
                  label: "Gov ID (Masked)",
                  value: `${kycDetail.governmentIdType} • ${kycDetail.governmentIdMasked}`,
                  mono: true,
                },
                {
                  label: "Payout Bank (Masked)",
                  value: `${kycDetail.bankName} • ${kycDetail.accountHolderName} (${kycDetail.bankAccountMasked})`,
                },
              ]}
            />

            <div>
              <h4 className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#64786E]">
                Verification Documents (Authenticated Signed URLs)
              </h4>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {kycDetail.documents.map((doc) => {
                  const isPdf =
                    doc.format?.toLowerCase() === "pdf" || doc.resourceType === "raw";
                  return (
                    <div key={doc.id} className="overflow-hidden rounded-xl border border-[#E2EBE6] bg-white">
                      <div className="flex items-center justify-between border-b border-[#E2EBE6] bg-[#F8FAF9] px-3 py-2 text-xs">
                        <span className="font-bold text-[#0D2621]">{doc.documentType}</span>
                        <a
                          href={doc.signedAccessUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[#235347] hover:underline"
                        >
                          <span>{isPdf ? "Open PDF" : "Open Full"}</span>
                          <ExternalLinkIcon size={12} />
                        </a>
                      </div>
                      {isPdf ? (
                        <div className="flex h-44 flex-col items-center justify-center gap-2 bg-[#F8FAF9]/60 px-4 text-center">
                          <span className="inline-flex items-center rounded-lg border border-[#235347]/20 bg-[#235347]/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#235347]">
                            PDF Document
                          </span>
                          <p className="text-xs text-[#52665F]">
                            Verified {doc.deliveryType} file. Open in a new tab to inspect.
                          </p>
                          <a
                            href={doc.signedAccessUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4DFD9] bg-white px-3 py-1.5 text-xs font-semibold text-[#0D2621] transition-colors hover:bg-[#F5F7F6]"
                          >
                            <span>View Document</span>
                            <ExternalLinkIcon size={13} />
                          </a>
                        </div>
                      ) : (
                        <KycImagePreview key={`${doc.id}-${doc.signedAccessUrl}`} doc={doc} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {kycDetail.status !== "APPROVED" && (
              <FormField label="Optional Approval Notes" htmlFor="kyc-approve-notes">
                <Textarea
                  id="kyc-approve-notes"
                  value={approveNotes}
                  onChange={(e) => setApproveNotes(e.target.value)}
                  placeholder="Verification notes recorded to audit trail..."
                />
              </FormField>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(rejectKycTarget)}
        onClose={() => setRejectKycTarget(null)}
        onConfirm={handleRejectKyc}
        title="Reject Rider KYC Application"
        description="Rejecting returns the rider to PENDING status and notifies them to re-submit corrected documents."
        confirmLabel="Reject KYC"
        variant="danger"
        requireReason
        reasonLabel="Rejection Reason"
        reasonPlaceholder="e.g., Driver's license photo is blurry or expired..."
        loading={kycMutations.reject.isPending}
      />

      <ConfirmDialog
        open={Boolean(riderActionTarget)}
        onClose={() => setRiderActionTarget(null)}
        onConfirm={handleConfirmRiderStatus}
        title={
          riderActionTarget
            ? `Set ${riderActionTarget.rider.firstName} ${riderActionTarget.rider.lastName} to ${riderActionTarget.nextStatus}?`
            : "Update Rider Status"
        }
        description="Suspending immediately forces the rider offline and unavailable for delivery dispatch."
        confirmLabel={`Set ${riderActionTarget?.nextStatus ?? ""}`}
        variant={riderActionTarget?.nextStatus === "ACTIVE" ? "primary" : "danger"}
        requireReason={riderActionTarget?.nextStatus !== "ACTIVE"}
        reasonLabel="Audit Reason"
        reasonPlaceholder="Provide suspension reason..."
        loading={updateRiderStatus.isPending}
      />
    </AdminShell>
  );
}
