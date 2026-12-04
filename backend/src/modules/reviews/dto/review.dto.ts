import { z } from "zod";

export const reviewTargetTypeSchema = z.enum(["RESTAURANT", "RIDER"]);
export type ReviewTargetType = z.infer<typeof reviewTargetTypeSchema>;

export const reviewModerationStatusSchema = z.enum(["PUBLISHED", "FLAGGED", "HIDDEN"]);
export type ReviewModerationStatusDto = z.infer<typeof reviewModerationStatusSchema>;

export const createReviewRequestSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type CreateReviewRequestDto = z.infer<typeof createReviewRequestSchema>;

export const updateReviewRequestSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    comment: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((val) => val.rating !== undefined || val.comment !== undefined, {
    message: "At least one of rating or comment must be provided",
  });

export type UpdateReviewRequestDto = z.infer<typeof updateReviewRequestSchema>;

export const listReviewsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(20),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

export type ListReviewsQueryDto = z.infer<typeof listReviewsQuerySchema>;

export const adminListReviewsQuerySchema = z.object({
  target: z.enum(["ALL", "RESTAURANT", "RIDER"]).default("ALL"),
  moderationStatus: reviewModerationStatusSchema.optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type AdminListReviewsQueryDto = z.infer<typeof adminListReviewsQuerySchema>;

export const moderateReviewRequestSchema = z
  .object({
    moderationStatus: reviewModerationStatusSchema,
    moderationNote: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export type ModerateReviewRequestDto = z.infer<typeof moderateReviewRequestSchema>;

export const publicReviewResponseSchema = z
  .object({
    id: z.string().uuid(),
    targetType: reviewTargetTypeSchema,
    orderId: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().nullable(),
    customerDisplayName: z.string(),
    moderationStatus: reviewModerationStatusSchema,
    canEdit: z.boolean(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export type PublicReviewResponseDto = z.infer<typeof publicReviewResponseSchema>;

export const ratingDistributionSchema = z
  .object({
    "1": z.number().int().nonnegative(),
    "2": z.number().int().nonnegative(),
    "3": z.number().int().nonnegative(),
    "4": z.number().int().nonnegative(),
    "5": z.number().int().nonnegative(),
  })
  .strict();

export type RatingDistributionDto = z.infer<typeof ratingDistributionSchema>;

export const ratingSummaryResponseSchema = z
  .object({
    averageRating: z.number().min(0).max(5),
    ratingCount: z.number().int().nonnegative(),
    distribution: ratingDistributionSchema,
  })
  .strict();

export type RatingSummaryResponseDto = z.infer<typeof ratingSummaryResponseSchema>;

export const paginatedPublicReviewsResponseSchema = z
  .object({
    summary: ratingSummaryResponseSchema,
    items: z.array(publicReviewResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export type PaginatedPublicReviewsResponseDto = z.infer<
  typeof paginatedPublicReviewsResponseSchema
>;

export const orderReviewsResponseSchema = z
  .object({
    orderId: z.string().uuid(),
    orderNumber: z.string(),
    orderStatus: z.string(),
    isDelivered: z.boolean(),
    canReviewRestaurant: z.boolean(),
    canReviewRider: z.boolean(),
    riderAssigned: z.boolean(),
    riderDisplayName: z.string().nullable(),
    restaurantName: z.string(),
    restaurantReview: publicReviewResponseSchema.nullable(),
    riderReview: publicReviewResponseSchema.nullable(),
  })
  .strict();

export type OrderReviewsResponseDto = z.infer<typeof orderReviewsResponseSchema>;

export const adminReviewResponseSchema = z
  .object({
    id: z.string().uuid(),
    targetType: reviewTargetTypeSchema,
    orderId: z.string().uuid(),
    orderNumber: z.string(),
    customerId: z.string().uuid(),
    customerName: z.string(),
    restaurantId: z.string().uuid().nullable(),
    restaurantName: z.string().nullable(),
    riderId: z.string().uuid().nullable(),
    riderName: z.string().nullable(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().nullable(),
    editCount: z.number().int().nonnegative(),
    moderationStatus: reviewModerationStatusSchema,
    moderationNote: z.string().nullable(),
    moderatedByUserId: z.string().uuid().nullable(),
    moderatedAt: z.string().nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

export type AdminReviewResponseDto = z.infer<typeof adminReviewResponseSchema>;

export const paginatedAdminReviewsResponseSchema = z
  .object({
    items: z.array(adminReviewResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export type PaginatedAdminReviewsResponseDto = z.infer<
  typeof paginatedAdminReviewsResponseSchema
>;
