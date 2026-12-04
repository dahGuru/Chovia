"use client";

import { useState } from "react";
import Link from "next/link";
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
  PageHeader,
  Select,
  StatusBadge,
  TableSkeleton,
  Textarea,
  formatDateTime,
  useToast,
  type TableColumn,
} from "@chovia/web-ui";
import { AdminShell } from "../../components/AdminShell";
import { useAdminReviews, useModerateReview } from "../../hooks/useAdminQueries";
import type {
  AdminReviewDto,
  ReviewModerationStatus,
  ReviewTargetType,
} from "../../types/admin-portal";

export default function AdminReviewsPage() {
  const toast = useToast();
  const [target, setTarget] = useState<"ALL" | ReviewTargetType>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [ratingFilter, setRatingFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [selectedReview, setSelectedReview] = useState<AdminReviewDto | null>(null);
  const [nextStatus, setNextStatus] = useState<ReviewModerationStatus>("PUBLISHED");
  const [moderationNote, setModerationNote] = useState("");

  const { data, isLoading, isError, refetch } = useAdminReviews({
    target,
    ...(statusFilter !== "ALL"
      ? { moderationStatus: statusFilter as ReviewModerationStatus }
      : {}),
    ...(ratingFilter !== "ALL" ? { rating: Number(ratingFilter) } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    page,
    limit: 20,
  });

  const moderateMutation = useModerateReview();

  const openModerationModal = (review: AdminReviewDto) => {
    setSelectedReview(review);
    setNextStatus(review.moderationStatus);
    setModerationNote(review.moderationNote ?? "");
  };

  const handleModerate = async () => {
    if (!selectedReview) return;
    try {
      await moderateMutation.mutateAsync({
        target: selectedReview.targetType,
        reviewId: selectedReview.id,
        moderationStatus: nextStatus,
        moderationNote: moderationNote.trim() || null,
      });
      toast.success(
        "Review updated",
        `Review #${selectedReview.orderNumber} marked as ${nextStatus}.`
      );
      setSelectedReview(null);
    } catch (err) {
      toast.error(
        "Moderation failed",
        err instanceof Error ? err.message : "Unable to update review."
      );
    }
  };

  const columns: Array<TableColumn<AdminReviewDto>> = [
    {
      key: "target",
      header: "Target",
      render: (row) => (
        <div className="space-y-0.5">
          <span className="inline-flex rounded-full bg-[#EEF2EF] px-2 py-0.5 text-[11px] font-semibold text-[#1E3B33]">
            {row.targetType}
          </span>
          <div className="text-sm font-medium text-[#111827]">
            {row.targetType === "RESTAURANT" ? row.restaurantName : row.riderName}
          </div>
        </div>
      ),
    },
    {
      key: "order",
      header: "Order & Customer",
      render: (row) => (
        <div className="space-y-0.5">
          <Link
            href={`/orders?search=${encodeURIComponent(row.orderNumber)}`}
            className="text-sm font-semibold text-[#235347] hover:underline"
          >
            #{row.orderNumber}
          </Link>
          <div className="text-xs text-[#6B7280]">{row.customerName}</div>
        </div>
      ),
    },
    {
      key: "rating",
      header: "Rating & Feedback",
      render: (row) => (
        <div className="max-w-md space-y-1">
          <div className="text-sm font-semibold text-amber-500">
            {"★".repeat(row.rating)}
            <span className="text-[#D1D5DB]">{"★".repeat(5 - row.rating)}</span>
            <span className="ml-1.5 text-xs text-[#374151]">({row.rating}/5)</span>
          </div>
          <p className="line-clamp-2 text-xs text-[#374151]">
            {row.comment || <span className="italic text-[#9CA3AF]">No comment</span>}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      header: "Moderation",
      render: (row) => (
        <div className="space-y-1">
          <StatusBadge status={row.moderationStatus} />
          {row.moderationNote && (
            <p className="max-w-[180px] truncate text-[11px] text-[#6B7280]">
              {row.moderationNote}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "createdAt",
      header: "Submitted",
      render: (row) => (
        <span className="text-xs text-[#6B7280]">{formatDateTime(row.createdAt)}</span>
      ),
    },
    {
      key: "actions",
      header: "Action",
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => openModerationModal(row)}>
          Moderate
        </Button>
      ),
    },
  ];

  return (
    <AdminShell>
      <div className="space-y-6">
        <PageHeader
          title="Reviews & Ratings Oversight"
          description="Audit customer ratings for restaurants and riders, and moderate abusive or spam reviews."
        />

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <FormField label="Search" htmlFor="reviews-search">
                <Input
                  id="reviews-search"
                  placeholder="Order #, name, or comment..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </FormField>
              <FormField label="Target" htmlFor="reviews-target">
                <Select
                  id="reviews-target"
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value as "ALL" | ReviewTargetType);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All targets</option>
                  <option value="RESTAURANT">Restaurants</option>
                  <option value="RIDER">Riders</option>
                </Select>
              </FormField>
              <FormField label="Moderation status" htmlFor="reviews-status">
                <Select
                  id="reviews-status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All statuses</option>
                  <option value="PUBLISHED">Published</option>
                  <option value="FLAGGED">Flagged</option>
                  <option value="HIDDEN">Hidden</option>
                </Select>
              </FormField>
              <FormField label="Star rating" htmlFor="reviews-rating">
                <Select
                  id="reviews-rating"
                  value={ratingFilter}
                  onChange={(e) => {
                    setRatingFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="ALL">All ratings</option>
                  <option value="5">5 stars</option>
                  <option value="4">4 stars</option>
                  <option value="3">3 stars</option>
                  <option value="2">2 stars</option>
                  <option value="1">1 star</option>
                </Select>
              </FormField>
            </div>
          </CardContent>
        </Card>

        {isError ? (
          <ErrorState
            message="Unable to load reviews."
            onRetry={() => void refetch()}
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Submitted Reviews</CardTitle>
              <CardDescription>
                {data ? `${data.total} total reviews` : "Loading..."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <TableSkeleton rows={6} />
              ) : (
                <DataTable<AdminReviewDto>
                  columns={columns}
                  data={data?.items ?? []}
                  rowKey={(r) => `${r.targetType}-${r.id}`}
                  emptyTitle="No reviews found"
                  emptyDescription="No customer reviews match your current filters."
                />
              )}

              {data && data.totalPages > 1 && (
                <div className="mt-4 flex items-center justify-between border-t border-[#E5E7EB] pt-4">
                  <span className="text-xs text-[#6B7280]">
                    Page {data.page} of {data.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page >= data.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        <Modal
          open={Boolean(selectedReview)}
          onClose={() => setSelectedReview(null)}
          title="Moderate Review"
          description={
            selectedReview
              ? `${selectedReview.targetType} review for order #${selectedReview.orderNumber}`
              : ""
          }
        >
          {selectedReview && (
            <div className="space-y-4">
              <div className="rounded-lg bg-[#F9FAFB] p-3 text-sm">
                <div className="font-semibold text-[#111827]">
                  {selectedReview.rating} ★ — {selectedReview.customerName}
                </div>
                <p className="mt-1 text-[#4B5563]">
                  {selectedReview.comment || "No written comment"}
                </p>
              </div>

              <FormField label="Moderation status" htmlFor="moderate-status">
                <Select
                  id="moderate-status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as ReviewModerationStatus)}
                >
                  <option value="PUBLISHED">PUBLISHED (visible &amp; counted in rating)</option>
                  <option value="FLAGGED">FLAGGED (under review)</option>
                  <option value="HIDDEN">HIDDEN (excluded from public rating)</option>
                </Select>
              </FormField>

              <FormField label="Moderation note (audit trail)" htmlFor="moderate-note">
                <Textarea
                  id="moderate-note"
                  placeholder="Reason for hiding, flagging, or restoring..."
                  value={moderationNote}
                  onChange={(e) => setModerationNote(e.target.value)}
                  rows={3}
                />
              </FormField>

              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setSelectedReview(null)}>
                  Cancel
                </Button>
                <Button loading={moderateMutation.isPending} onClick={() => void handleModerate()}>
                  Save Moderation
                </Button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    </AdminShell>
  );
}
