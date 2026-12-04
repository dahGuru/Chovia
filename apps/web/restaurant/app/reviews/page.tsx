"use client";

import { useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  FormField,
  LoadingSpinner,
  PageHeader,
  Select,
  StatusBadge,
  formatDateTime,
} from "@chovia/web-ui";
import { RestaurantShell } from "../../components/RestaurantShell";
import {
  useActiveRestaurant,
  useManagedRestaurantReviews,
} from "../../hooks/useRestaurantQueries";

export default function RestaurantReviewsPage() {
  const { activeRestaurant } = useActiveRestaurant();
  const [page, setPage] = useState(1);
  const [ratingFilter, setRatingFilter] = useState<string>("ALL");

  const ratingNum = ratingFilter === "ALL" ? undefined : Number(ratingFilter);

  const { data, isLoading, isError, refetch } = useManagedRestaurantReviews(
    activeRestaurant?.id,
    {
      page,
      limit: 15,
      ...(ratingNum !== undefined ? { rating: ratingNum } : {}),
    }
  );

  const summary = data?.summary;
  const totalReviews = summary?.ratingCount ?? 0;

  return (
    <RestaurantShell>
      <div className="space-y-6">
        <PageHeader
          title="Customer Reviews"
          description="Monitor ratings, star distribution, and verified customer feedback."
          actions={
            <div className="w-44">
              <FormField label="Filter rating" htmlFor="restaurant-rating-filter">
                <Select
                  id="restaurant-rating-filter"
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
          }
        />

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <LoadingSpinner label="Loading restaurant reviews..." />
          </div>
        ) : isError || !data ? (
          <ErrorState
            message="Failed to load reviews for this restaurant."
            onRetry={() => void refetch()}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <Card>
                <CardHeader>
                  <CardTitle>Average Rating</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-baseline gap-2">
                    <span className="text-4xl font-bold text-[#111827]">
                      {totalReviews > 0 ? summary!.averageRating.toFixed(1) : "—"}
                    </span>
                    <span className="text-lg text-amber-500">★</span>
                  </div>
                  <p className="mt-1 text-sm text-[#6B7280]">
                    Based on {totalReviews} published{" "}
                    {totalReviews === 1 ? "review" : "reviews"}
                  </p>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2">
                <CardHeader>
                  <CardTitle>Rating Distribution</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {(["5", "4", "3", "2", "1"] as const).map((star) => {
                      const count = summary?.distribution[star] ?? 0;
                      const pct =
                        totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                      return (
                        <div key={star} className="flex items-center gap-3 text-sm">
                          <span className="w-12 font-medium text-[#374151]">
                            {star} ★
                          </span>
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#E5E7EB]">
                            <div
                              className="h-full rounded-full bg-amber-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-16 text-right text-xs text-[#6B7280]">
                            {count} ({pct}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader>
                <CardTitle>Customer Feedback</CardTitle>
                <CardDescription>
                  {data.total} matching {data.total === 1 ? "review" : "reviews"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {data.items.length === 0 ? (
                  <EmptyState
                    title="No reviews yet"
                    description="Customer ratings and feedback will appear here after orders are delivered."
                  />
                ) : (
                  <div className="divide-y divide-[#E5E7EB]">
                    {data.items.map((review) => (
                      <div key={review.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="font-semibold text-[#111827]">
                              {review.customerDisplayName}
                            </span>
                            <span className="text-sm font-semibold text-amber-500">
                              {"★".repeat(review.rating)}
                              <span className="text-[#D1D5DB]">
                                {"★".repeat(5 - review.rating)}
                              </span>
                            </span>
                            {review.moderationStatus !== "PUBLISHED" && (
                              <StatusBadge status={review.moderationStatus} />
                            )}
                          </div>
                          <span className="text-xs text-[#6B7280]">
                            {formatDateTime(review.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-[#374151]">
                          {review.comment || (
                            <span className="italic text-[#9CA3AF]">
                              No written comment
                            </span>
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {data.totalPages > 1 && (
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
          </>
        )}
      </div>
    </RestaurantShell>
  );
}
