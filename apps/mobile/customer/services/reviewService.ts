import { z } from "zod";
import { api } from "./api";
import { parseApiResponse } from "./restaurantService";

export const reviewItemSchema = z.object({
  id: z.string().uuid(),
  targetType: z.enum(["RESTAURANT", "RIDER"]),
  orderId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().nullable(),
  customerDisplayName: z.string(),
  moderationStatus: z.enum(["PUBLISHED", "FLAGGED", "HIDDEN"]),
  canEdit: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type ReviewItemDto = z.infer<typeof reviewItemSchema>;

export const ratingSummarySchema = z.object({
  averageRating: z.number().min(0).max(5),
  ratingCount: z.number().int().nonnegative(),
  distribution: z.object({
    "1": z.number().int().nonnegative(),
    "2": z.number().int().nonnegative(),
    "3": z.number().int().nonnegative(),
    "4": z.number().int().nonnegative(),
    "5": z.number().int().nonnegative(),
  }),
});

export const paginatedReviewsSchema = z.object({
  summary: ratingSummarySchema,
  items: z.array(reviewItemSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  totalPages: z.number().int().nonnegative(),
});

export type PaginatedReviewsDto = z.infer<typeof paginatedReviewsSchema>;

export const orderReviewsSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  orderStatus: z.string(),
  isDelivered: z.boolean(),
  canReviewRestaurant: z.boolean(),
  canReviewRider: z.boolean(),
  riderAssigned: z.boolean(),
  riderDisplayName: z.string().nullable(),
  restaurantName: z.string(),
  restaurantReview: reviewItemSchema.nullable(),
  riderReview: reviewItemSchema.nullable(),
});

export type OrderReviewsDto = z.infer<typeof orderReviewsSchema>;

export interface ReviewPayload {
  rating: number;
  comment?: string | null;
}

export const reviewService = {
  async getOrderReviews(orderId: string): Promise<OrderReviewsDto> {
    const { data } = await api.get<unknown>(`/orders/${orderId}/reviews`);
    return parseApiResponse(`/orders/${orderId}/reviews`, orderReviewsSchema, data);
  },

  async submitRestaurantReview(orderId: string, payload: ReviewPayload): Promise<ReviewItemDto> {
    const { data } = await api.post<unknown>(`/orders/${orderId}/reviews/restaurant`, payload);
    return parseApiResponse(`/orders/${orderId}/reviews/restaurant`, reviewItemSchema, data);
  },

  async editRestaurantReview(orderId: string, payload: ReviewPayload): Promise<ReviewItemDto> {
    const { data } = await api.patch<unknown>(`/orders/${orderId}/reviews/restaurant`, payload);
    return parseApiResponse(`/orders/${orderId}/reviews/restaurant`, reviewItemSchema, data);
  },

  async submitRiderReview(orderId: string, payload: ReviewPayload): Promise<ReviewItemDto> {
    const { data } = await api.post<unknown>(`/orders/${orderId}/reviews/rider`, payload);
    return parseApiResponse(`/orders/${orderId}/reviews/rider`, reviewItemSchema, data);
  },

  async editRiderReview(orderId: string, payload: ReviewPayload): Promise<ReviewItemDto> {
    const { data } = await api.patch<unknown>(`/orders/${orderId}/reviews/rider`, payload);
    return parseApiResponse(`/orders/${orderId}/reviews/rider`, reviewItemSchema, data);
  },

  async listRestaurantReviews(
    restaurantId: string,
    params?: { page?: number; limit?: number; rating?: number }
  ): Promise<PaginatedReviewsDto> {
    const { data } = await api.get<unknown>(`/restaurants/${restaurantId}/reviews`, {
      params,
    });
    return parseApiResponse(
      `/restaurants/${restaurantId}/reviews`,
      paginatedReviewsSchema,
      data
    );
  },
};
