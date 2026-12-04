import { z } from "zod";
import { GEOSPATIAL_CONSTRAINTS, AUTH_CONSTRAINTS } from "@chovia/validation";

export const listRestaurantsQuerySchema = z.object({
  search: z.string().optional(),
  cuisineId: z.string().uuid().optional(),
  latitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.latitude.max)
    .optional(),
  longitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.longitude.max)
    .optional(),
  radiusKm: z.coerce.number().positive().max(50).default(10),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListRestaurantsQueryDto = z.infer<typeof listRestaurantsQuerySchema>;

export const createRestaurantRequestSchema = z
  .object({
    name: z.string().min(2, "Name must be at least 2 characters").max(100).trim(),
    description: z.string().max(500).optional(),
    phone: z
      .string()
      .regex(AUTH_CONSTRAINTS.phone.pattern, AUTH_CONSTRAINTS.phone.message)
      .trim(),
    email: z.string().email().optional(),
    address: z.string().min(5, "Address must be at least 5 characters").max(255).trim(),
    placeId: z.string().trim().min(1).max(255).nullable().optional(),
    placeProvider: z.enum(["GOOGLE", "GEOAPIFY", "OSM"]).nullable().optional(),
    latitude: z
      .number()
      .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
      .max(GEOSPATIAL_CONSTRAINTS.latitude.max),
    longitude: z
      .number()
      .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
      .max(GEOSPATIAL_CONSTRAINTS.longitude.max),
    maxDeliveryDistanceKm: z.number().positive().max(30).default(15),
    cuisineIds: z.array(z.string().uuid()).optional(),
    ownerUserId: z.string().uuid().optional(),
  })
  .strict();

export type CreateRestaurantRequestDto = z.infer<typeof createRestaurantRequestSchema>;

export const updateRestaurantRequestSchema = z
  .object({
    name: z.string().min(2).max(100).optional(),
    description: z.string().max(500).optional(),
    logoUrl: z.string().url().nullable().optional(),
    coverImageUrl: z.string().url().nullable().optional(),
    phone: z
      .string()
      .regex(AUTH_CONSTRAINTS.phone.pattern, AUTH_CONSTRAINTS.phone.message)
      .optional(),
    email: z.string().email().optional(),
    address: z.string().min(5).max(255).optional(),
    placeId: z.string().trim().min(1).max(255).nullable().optional(),
    placeProvider: z.enum(["GOOGLE", "GEOAPIFY", "OSM"]).nullable().optional(),
    latitude: z
      .number()
      .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
      .max(GEOSPATIAL_CONSTRAINTS.latitude.max)
      .optional(),
    longitude: z
      .number()
      .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
      .max(GEOSPATIAL_CONSTRAINTS.longitude.max)
      .optional(),
    maxDeliveryDistanceKm: z.number().positive().max(30).optional(),
    cuisineIds: z.array(z.string().uuid()).optional(),
  })
  .strict();

export type UpdateRestaurantRequestDto = z.infer<typeof updateRestaurantRequestSchema>;

export const updateAvailabilityRequestSchema = z
  .object({
    availability: z.enum(["OPEN", "CLOSED", "SUSPENDED"]),
    manualClosure: z.boolean().optional(),
  })
  .strict();

export type UpdateAvailabilityRequestDto = z.infer<typeof updateAvailabilityRequestSchema>;

export const DAY_OF_WEEK_VALUES = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const operatingHourEntrySchema = z
  .object({
    dayOfWeek: z.enum(DAY_OF_WEEK_VALUES),
    isClosed: z.boolean(),
    openTime: z.string().regex(HH_MM_REGEX, "openTime must be HH:mm (24h)").nullable().optional(),
    closeTime: z.string().regex(HH_MM_REGEX, "closeTime must be HH:mm (24h)").nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (!val.isClosed) {
      if (!val.openTime || !val.closeTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["openTime"],
          message: "openTime and closeTime are required when day is open",
        });
      } else if (val.openTime >= val.closeTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["closeTime"],
          message: "closeTime must be later than openTime",
        });
      }
    }
  });

export type OperatingHourEntryDto = z.infer<typeof operatingHourEntrySchema>;

export const upsertOperatingHoursRequestSchema = z
  .object({
    hours: z.array(operatingHourEntrySchema).min(1).max(7),
  })
  .strict();

export type UpsertOperatingHoursRequestDto = z.infer<typeof upsertOperatingHoursRequestSchema>;

export const restaurantMetricsResponseSchema = z
  .object({
    restaurantId: z.string().uuid(),
    restaurantName: z.string(),
    status: z.enum(["PENDING_APPROVAL", "ACTIVE", "REJECTED", "SUSPENDED"]),
    availability: z.enum(["OPEN", "CLOSED", "SUSPENDED"]),
    todayOrdersCount: z.number().int().nonnegative(),
    todayGrossRevenueMinor: z.number().int().nonnegative(),
    countsByStatus: z.object({
      confirmed: z.number().int().nonnegative(),
      preparing: z.number().int().nonnegative(),
      ready: z.number().int().nonnegative(),
      assigned: z.number().int().nonnegative(),
      outForDelivery: z.number().int().nonnegative(),
      delivered: z.number().int().nonnegative(),
      cancelled: z.number().int().nonnegative(),
      rejected: z.number().int().nonnegative(),
    }),
    financialSummary: z.object({
      completedOrdersCount: z.number().int().nonnegative(),
      grossSubtotalMinor: z.number().int().nonnegative(),
      totalCommissionMinor: z.number().int().nonnegative(),
      estimatedNetAfterCommissionMinor: z.number().int().nonnegative(),
      totalRefundedMinor: z.number().int().nonnegative(),
      disclaimer: z.string(),
    }),
    dailyTrend: z.array(
      z.object({
        date: z.string(),
        ordersCount: z.number().int().nonnegative(),
        grossRevenueMinor: z.number().int().nonnegative(),
      })
    ),
  })
  .strict();

export type RestaurantMetricsResponseDto = z.infer<typeof restaurantMetricsResponseSchema>;

export const restaurantResponseSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    description: z.string().nullable().optional(),
    logoUrl: z.string().nullable().optional(),
    coverImageUrl: z.string().nullable().optional(),
    phone: z.string(),
    email: z.string().nullable().optional(),
    address: z.string(),
    placeId: z.string().nullable().optional(),
    placeProvider: z.string().nullable().optional(),
    latitude: z.number(),
    longitude: z.number(),
    maxDeliveryDistanceKm: z.number(),
    status: z.enum(["PENDING_APPROVAL", "ACTIVE", "REJECTED", "SUSPENDED"]),
    availability: z.enum(["OPEN", "CLOSED", "SUSPENDED"]),
    manualClosure: z.boolean().optional(),
    rejectionReason: z.string().nullable().optional(),
    averageRating: z.number().min(0).max(5).optional(),
    ratingCount: z.number().int().nonnegative().optional(),
    distanceKm: z.number().nullable().optional(),
    cuisines: z.array(z.string()).optional(),
    cuisineIds: z.array(z.string().uuid()).optional(),
    ownerUserId: z.string().uuid().optional(),
    owner: z
      .object({
        id: z.string().uuid(),
        name: z.string(),
        email: z.string().email(),
        phone: z.string(),
      })
      .nullable()
      .optional(),
    membershipRole: z.enum(["RESTAURANT_OWNER", "RESTAURANT_STAFF"]).nullable().optional(),
    operatingHours: z
      .array(
        z.object({
          dayOfWeek: z.enum(DAY_OF_WEEK_VALUES),
          isClosed: z.boolean(),
          openTime: z.string().nullable().optional(),
          closeTime: z.string().nullable().optional(),
        })
      )
      .optional(),
    createdAt: z.string(),
  })
  .strict();

export type RestaurantResponseDto = z.infer<typeof restaurantResponseSchema>;

export const paginatedRestaurantsResponseSchema = z
  .object({
    items: z.array(restaurantResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export type PaginatedRestaurantsResponseDto = z.infer<typeof paginatedRestaurantsResponseSchema>;
