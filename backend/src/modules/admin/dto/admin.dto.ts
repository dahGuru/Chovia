import { z } from "zod";
import { orderResponseSchema } from "../../orders/dto/order.dto.js";
import { identityChangeRequestResponseSchema } from "../../restaurants/dto/identity-change.dto.js";

export const updateRestaurantStatusSchema = z
  .object({
    status: z.enum(["PENDING_APPROVAL", "ACTIVE", "REJECTED", "SUSPENDED"]),
    reason: z.string().max(255).trim().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.status === "REJECTED" || val.status === "SUSPENDED") &&
      (!val.reason || val.reason.length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "A reason (minimum 3 characters) is required when rejecting or suspending a restaurant",
      });
    }
  });

export type UpdateRestaurantStatusDto = z.infer<typeof updateRestaurantStatusSchema>;

export const updateRiderStatusByAdminSchema = z
  .object({
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    reason: z.string().max(255).trim().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.status === "SUSPENDED" || val.status === "DEACTIVATED") &&
      (!val.reason || val.reason.length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "A reason (minimum 3 characters) is required when suspending or deactivating a rider",
      });
    }
  });

export type UpdateRiderStatusByAdminDto = z.infer<typeof updateRiderStatusByAdminSchema>;

export const updateUserStatusByAdminSchema = z
  .object({
    status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    reason: z.string().max(255).trim().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      (val.status === "SUSPENDED" || val.status === "DEACTIVATED") &&
      (!val.reason || val.reason.length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "A reason (minimum 3 characters) is required when suspending or deactivating a user",
      });
    }
  });

export type UpdateUserStatusByAdminDto = z.infer<typeof updateUserStatusByAdminSchema>;

export const listAuditLogsQuerySchema = z.object({
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  action: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAuditLogsQueryDto = z.infer<typeof listAuditLogsQuerySchema>;

export const platformMetricsResponseSchema = z
  .object({
    users: z.object({
      total: z.number().int(),
      customers: z.number().int(),
      riders: z.number().int(),
      restaurantStaff: z.number().int(),
    }),
    restaurants: z.object({
      total: z.number().int(),
      active: z.number().int(),
      pendingApproval: z.number().int(),
    }),
    orders: z.object({
      total: z.number().int(),
      delivered: z.number().int(),
      cancelled: z.number().int(),
      pending: z.number().int(),
      gmvMinor: z.number().int(),
      gmvFormatted: z.string(),
    }),
  })
  .strict();

export type PlatformMetricsResponseDto = z.infer<typeof platformMetricsResponseSchema>;

export const adminOverviewResponseSchema = z
  .object({
    metrics: platformMetricsResponseSchema,
    riders: z.object({
      total: z.number().int(),
      active: z.number().int(),
      online: z.number().int(),
      pendingKyc: z.number().int(),
    }),
    refunds: z.object({
      totalCount: z.number().int(),
      pendingOrProcessingCount: z.number().int(),
      refundedTotalMinor: z.number().int(),
      refundedTotalFormatted: z.string(),
    }),
    dailyTrend: z.array(
      z.object({
        date: z.string(),
        ordersCount: z.number().int().nonnegative(),
        gmvMinor: z.number().int().nonnegative(),
      }),
    ),
  })
  .strict();

export type AdminOverviewResponseDto = z.infer<typeof adminOverviewResponseSchema>;

export const auditLogResponseSchema = z
  .object({
    id: z.string().uuid(),
    actorUserId: z.string().nullable().optional(),
    actorName: z.string().nullable().optional(),
    action: z.string(),
    entityType: z.string(),
    entityId: z.string().nullable().optional(),
    before: z.any().optional(),
    after: z.any().optional(),
    metadata: z.any().optional(),
    createdAt: z.string(),
  })
  .strict();

export type AuditLogResponseDto = z.infer<typeof auditLogResponseSchema>;

export const paginatedAuditLogsResponseSchema = z
  .object({
    items: z.array(auditLogResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const listAdminRestaurantsQuerySchema = z.object({
  status: z.enum(["PENDING_APPROVAL", "ACTIVE", "REJECTED", "SUSPENDED"]).optional(),
  availability: z.enum(["OPEN", "CLOSED", "SUSPENDED"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminRestaurantsQueryDto = z.infer<typeof listAdminRestaurantsQuerySchema>;

export const adminRestaurantResponseSchema = z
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
    latitude: z.number(),
    longitude: z.number(),
    maxDeliveryDistanceKm: z.number(),
    status: z.enum(["PENDING_APPROVAL", "ACTIVE", "REJECTED", "SUSPENDED"]),
    availability: z.enum(["OPEN", "CLOSED", "SUSPENDED"]),
    manualClosure: z.boolean(),
    rejectionReason: z.string().nullable().optional(),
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
    cuisines: z.array(z.string()),
    staffCount: z.number().int().nonnegative(),
    ordersCount: z.number().int().nonnegative(),
    approvedAt: z.string().nullable().optional(),
    suspendedAt: z.string().nullable().optional(),
    createdAt: z.string(),
  })
  .strict();

export type AdminRestaurantResponseDto = z.infer<typeof adminRestaurantResponseSchema>;

export const paginatedAdminRestaurantsResponseSchema = z
  .object({
    items: z.array(adminRestaurantResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const listAdminRidersQuerySchema = z.object({
  status: z.enum(["PENDING", "ACTIVE", "SUSPENDED", "DEACTIVATED"]).optional(),
  isOnline: z.enum(["true", "false"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminRidersQueryDto = z.infer<typeof listAdminRidersQuerySchema>;

export const adminRiderResponseSchema = z
  .object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    firstName: z.string(),
    lastName: z.string(),
    email: z.string().email(),
    phone: z.string(),
    userStatus: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    kycStatus: z.enum(["PENDING", "UNDER_REVIEW", "APPROVED", "REJECTED"]).nullable(),
    kycApplicationId: z.string().uuid().nullable(),
    isOnline: z.boolean(),
    isAvailable: z.boolean(),
    lastLatitude: z.number().nullable().optional(),
    lastLongitude: z.number().nullable().optional(),
    lastLocationUpdatedAt: z.string().nullable().optional(),
    operatingCity: z.string().nullable().optional(),
    vehicleType: z.string().nullable().optional(),
    vehiclePlateNumber: z.string().nullable().optional(),
    deliveriesCount: z.number().int().nonnegative(),
    createdAt: z.string(),
  })
  .strict();

export type AdminRiderResponseDto = z.infer<typeof adminRiderResponseSchema>;

export const paginatedAdminRidersResponseSchema = z
  .object({
    items: z.array(adminRiderResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const listAdminCustomersQuerySchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminCustomersQueryDto = z.infer<typeof listAdminCustomersQuerySchema>;

export const adminCustomerResponseSchema = z
  .object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    firstName: z.string(),
    lastName: z.string(),
    email: z.string().email(),
    phone: z.string(),
    userStatus: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    emailVerified: z.boolean(),
    phoneVerified: z.boolean(),
    ordersCount: z.number().int().nonnegative(),
    addressesCount: z.number().int().nonnegative(),
    createdAt: z.string(),
  })
  .strict();

export type AdminCustomerResponseDto = z.infer<typeof adminCustomerResponseSchema>;

export const paginatedAdminCustomersResponseSchema = z
  .object({
    items: z.array(adminCustomerResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const createCuisineRequestSchema = z
  .object({
    name: z.string().min(2, "Cuisine name must be at least 2 characters").max(80).trim(),
    imageUrl: z.string().url().nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export type CreateCuisineRequestDto = z.infer<typeof createCuisineRequestSchema>;

export const updateCuisineRequestSchema = z
  .object({
    name: z.string().min(2).max(80).trim().optional(),
    imageUrl: z.string().url().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateCuisineRequestDto = z.infer<typeof updateCuisineRequestSchema>;

export const adminCuisineResponseSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    imageUrl: z.string().nullable().optional(),
    isActive: z.boolean(),
    restaurantsCount: z.number().int().nonnegative().optional(),
    createdAt: z.string(),
  })
  .strict();

export type AdminCuisineResponseDto = z.infer<typeof adminCuisineResponseSchema>;

export const createGlobalCategoryRequestSchema = z
  .object({
    name: z.string().min(2, "Category name must be at least 2 characters").max(80).trim(),
    slug: z
      .string()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens")
      .optional(),
    kind: z.enum(["FOOD", "DRINK"]),
    description: z.string().max(255).nullable().optional(),
    imageUrl: z.string().url().nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export type CreateGlobalCategoryRequestDto = z.infer<typeof createGlobalCategoryRequestSchema>;

export const updateGlobalCategoryRequestSchema = z
  .object({
    name: z.string().min(2).max(80).trim().optional(),
    slug: z
      .string()
      .min(2)
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must use lowercase letters, numbers, and hyphens")
      .optional(),
    kind: z.enum(["FOOD", "DRINK"]).optional(),
    description: z.string().max(255).nullable().optional(),
    imageUrl: z.string().url().nullable().optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateGlobalCategoryRequestDto = z.infer<typeof updateGlobalCategoryRequestSchema>;

export const adminGlobalCategoryResponseSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    kind: z.enum(["FOOD", "DRINK"]),
    description: z.string().nullable().optional(),
    imageUrl: z.string().nullable().optional(),
    sortOrder: z.number().int(),
    isActive: z.boolean(),
    menuItemsCount: z.number().int().nonnegative().optional(),
    createdAt: z.string(),
  })
  .strict();

export type AdminGlobalCategoryResponseDto = z.infer<typeof adminGlobalCategoryResponseSchema>;

export const listAdminOrdersQuerySchema = z.object({
  status: z.string().optional(),
  paymentStatus: z.enum(["PENDING", "SUCCESS", "FAILED", "ABANDONED"]).optional(),
  restaurantId: z.string().uuid().optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminOrdersQueryDto = z.infer<typeof listAdminOrdersQuerySchema>;

export const paginatedAdminOrdersResponseSchema = z
  .object({
    items: z.array(orderResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const listAdminPaymentsQuerySchema = z.object({
  status: z.enum(["PENDING", "SUCCESS", "FAILED", "ABANDONED"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminPaymentsQueryDto = z.infer<typeof listAdminPaymentsQuerySchema>;

export const reconcileAdminPaymentParamsSchema = z
  .object({ paymentId: z.string().uuid() })
  .strict();
export const reconcileAdminPaymentRequestSchema = z
  .object({ reason: z.string().trim().min(5).max(500) })
  .strict();
export const reconcileAdminPaymentResponseSchema = z
  .object({
    reconciled: z.boolean(),
    status: z.string(),
    reason: z.string().optional(),
  })
  .strict();
export const reconcileAdminWithdrawalParamsSchema = z
  .object({ withdrawalId: z.string().uuid() })
  .strict();
export const reconcileAdminWithdrawalResponseSchema = z
  .object({
    id: z.string().uuid(),
    status: z.string(),
    providerStatus: z.string(),
  })
  .strict();

export const adminPaymentResponseSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    orderNumber: z.string(),
    orderStatus: z.string(),
    restaurantName: z.string(),
    customerName: z.string().nullable(),
    provider: z.string(),
    providerReference: z.string(),
    amountMinor: z.number().int(),
    amountFormatted: z.string(),
    currency: z.string(),
    status: z.enum(["PENDING", "SUCCESS", "FAILED", "ABANDONED"]),
    refundedAmountMinor: z.number().int(),
    activeReservedRefundMinor: z.number().int(),
    remainingRefundableMinor: z.number().int(),
    paidAt: z.string().nullable().optional(),
    attempts: z.array(
      z
        .object({
          reference: z.string(),
          attemptNumber: z.number().int().positive(),
          status: z.enum([
            "INITIALIZING",
            "PENDING",
            "SUCCESS",
            "FAILED",
            "ABANDONED",
            "RECONCILIATION_REQUIRED",
          ]),
          amountMinor: z.number().int(),
          currency: z.string(),
          completedAt: z.string().nullable(),
        })
        .strict(),
    ),
    createdAt: z.string(),
  })
  .strict();

export type AdminPaymentResponseDto = z.infer<typeof adminPaymentResponseSchema>;

export const paginatedAdminPaymentsResponseSchema = z
  .object({
    items: z.array(adminPaymentResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const listAdminRefundsQuerySchema = z.object({
  status: z.enum(["REFUND_PENDING", "PROCESSING", "REFUNDED", "FAILED"]).optional(),
  orderId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListAdminRefundsQueryDto = z.infer<typeof listAdminRefundsQuerySchema>;

export const adminRefundResponseSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    orderNumber: z.string(),
    amountMinor: z.number().int(),
    amountFormatted: z.string(),
    currency: z.string(),
    status: z.enum(["REFUND_PENDING", "PROCESSING", "REFUNDED", "FAILED"]),
    providerRefundId: z.string().nullable().optional(),
    providerReference: z.string().nullable().optional(),
    reason: z.string().nullable().optional(),
    failureReason: z.string().nullable().optional(),
    requestedAt: z.string(),
    completedAt: z.string().nullable().optional(),
  })
  .strict();

export type AdminRefundResponseDto = z.infer<typeof adminRefundResponseSchema>;

export const paginatedAdminRefundsResponseSchema = z
  .object({
    items: z.array(adminRefundResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();

export const adminPricingConfigsResponseSchema = z
  .object({
    readOnly: z.literal(true),
    lockNotice: z.string(),
    activeFormula: z.object({
      baseDeliveryFeeMinor: z.number().int(),
      perKmDeliveryFeeMinor: z.number().int(),
      baseDeliveryRadiusKm: z.number(),
      platformFeeEnabled: z.boolean(),
      platformFeePercent: z.number(),
      platformFeeMinimumMinor: z.number().int(),
      restaurantCommissionPercent: z.number(),
      deliveryCommissionPercent: z.number(),
    }),
    commissions: z.array(
      z.object({
        id: z.string().uuid(),
        type: z.enum(["RESTAURANT", "DELIVERY"]),
        restaurantId: z.string().uuid().nullable().optional(),
        rateBps: z.number().int().min(0).max(10000).nullable().optional(),
        amount: z.number(),
        status: z.enum(["ACTIVE", "INACTIVE"]),
        effectiveFrom: z.string(),
        effectiveTo: z.string().nullable().optional(),
      }),
    ),
    deliveryPricing: z.array(
      z.object({
        id: z.string().uuid(),
        name: z.string(),
        baseFeeMinor: z.number().int(),
        perKmFeeMinor: z.number().int(),
        minimumFeeMinor: z.number().int(),
        maximumFeeMinor: z.number().int().nullable().optional(),
        status: z.enum(["ACTIVE", "INACTIVE"]),
        effectiveFrom: z.string(),
        effectiveTo: z.string().nullable().optional(),
      }),
    ),
  })
  .strict();

export type AdminPricingConfigsResponseDto = z.infer<typeof adminPricingConfigsResponseSchema>;

export const listIdentityChangeRequestsQuerySchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "REJECTED"]).optional(),
  restaurantId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type ListIdentityChangeRequestsQueryDto = z.infer<
  typeof listIdentityChangeRequestsQuerySchema
>;

export const approveIdentityChangeSchema = z
  .object({
    notes: z.string().max(500).trim().optional(),
  })
  .strict();

export type ApproveIdentityChangeRequestDto = z.infer<typeof approveIdentityChangeSchema>;

export const rejectIdentityChangeSchema = z
  .object({
    reason: z
      .string()
      .min(5, "A rejection reason (minimum 5 characters) is required")
      .max(500)
      .trim(),
  })
  .strict();

export type RejectIdentityChangeRequestDto = z.infer<typeof rejectIdentityChangeSchema>;

export const paginatedIdentityChangeRequestsResponseSchema = z
  .object({
    items: z.array(identityChangeRequestResponseSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  })
  .strict();
