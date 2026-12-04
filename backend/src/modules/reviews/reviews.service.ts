import { prisma } from "../../database/prisma.js";
import type { Prisma } from "../../generated/prisma/client.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { auditService } from "../audit/audit.service.js";
import type {
  AdminListReviewsQueryDto,
  AdminReviewResponseDto,
  CreateReviewRequestDto,
  ListReviewsQueryDto,
  ModerateReviewRequestDto,
  OrderReviewsResponseDto,
  PaginatedAdminReviewsResponseDto,
  PaginatedPublicReviewsResponseDto,
  PublicReviewResponseDto,
  RatingDistributionDto,
  ReviewTargetType,
  UpdateReviewRequestDto,
} from "./dto/review.dto.js";

const EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

function normalizeComment(comment: string | null | undefined): string | null {
  if (comment === undefined || comment === null) {
    return null;
  }
  const trimmed = comment.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatCustomerDisplayName(
  firstName?: string | null,
  lastName?: string | null
): string {
  const first = (firstName ?? "").trim();
  const last = (lastName ?? "").trim();
  if (!first && !last) {
    return "Verified Customer";
  }
  if (!last) {
    return first;
  }
  return `${first} ${last.charAt(0).toUpperCase()}.`.trim();
}

function roundRating(avg: number | null | undefined): number {
  if (avg === null || avg === undefined || Number.isNaN(avg)) {
    return 0;
  }
  return Math.round(avg * 100) / 100;
}

function canCustomerEdit(
  review: {
    customerId: string;
    editCount: number;
    moderationStatus: "PUBLISHED" | "FLAGGED" | "HIDDEN";
    createdAt: Date;
  },
  viewerCustomerId?: string | null
): boolean {
  if (!viewerCustomerId || review.customerId !== viewerCustomerId) {
    return false;
  }
  if (review.moderationStatus === "HIDDEN") {
    return false;
  }
  if (review.editCount >= 1) {
    return false;
  }
  return Date.now() - review.createdAt.getTime() <= EDIT_WINDOW_MS;
}

function buildEmptyDistribution(): RatingDistributionDto {
  return { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
}

function serializePublicReview(
  targetType: ReviewTargetType,
  review: {
    id: string;
    orderId: string;
    customerId: string;
    rating: number;
    comment: string | null;
    editCount: number;
    moderationStatus: "PUBLISHED" | "FLAGGED" | "HIDDEN";
    createdAt: Date;
    updatedAt: Date;
    customer: {
      firstName: string;
      lastName: string;
    };
  },
  viewerCustomerId?: string | null
): PublicReviewResponseDto {
  return {
    id: review.id,
    targetType,
    orderId: review.orderId,
    rating: review.rating,
    comment: review.comment,
    customerDisplayName: formatCustomerDisplayName(
      review.customer.firstName,
      review.customer.lastName
    ),
    moderationStatus: review.moderationStatus,
    canEdit: canCustomerEdit(review, viewerCustomerId),
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  };
}

export class ReviewsService {
  private async getCustomerProfileOrThrow(
    tx: Prisma.TransactionClient,
    userId: string
  ) {
    const customer = await tx.customerProfile.findUnique({
      where: { userId },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!customer) {
      throw new ForbiddenError("Customer profile required to submit or edit reviews");
    }
    return customer;
  }

  private async recalculateRestaurantRating(
    tx: Prisma.TransactionClient,
    restaurantId: string
  ) {
    if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
      await tx.$queryRaw`SELECT id FROM restaurants WHERE id = ${restaurantId}::uuid FOR UPDATE`;
    }

    const agg = await tx.restaurantReview.aggregate({
      where: { restaurantId, moderationStatus: "PUBLISHED" },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const averageRating = roundRating(agg._avg.rating);
    const ratingCount = agg._count.rating;

    await tx.restaurant.update({
      where: { id: restaurantId },
      data: {
        averageRating,
        ratingCount,
      },
    });

    return { averageRating, ratingCount };
  }

  private async recalculateRiderRating(
    tx: Prisma.TransactionClient,
    riderId: string
  ) {
    if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === "function") {
      await tx.$queryRaw`SELECT id FROM rider_profiles WHERE id = ${riderId}::uuid FOR UPDATE`;
    }

    const agg = await tx.riderReview.aggregate({
      where: { riderId, moderationStatus: "PUBLISHED" },
      _avg: { rating: true },
      _count: { rating: true },
    });

    const averageRating = roundRating(agg._avg.rating);
    const ratingCount = agg._count.rating;

    await tx.riderProfile.update({
      where: { id: riderId },
      data: {
        averageRating,
        ratingCount,
      },
    });

    return { averageRating, ratingCount };
  }

  async createRestaurantReview(
    userId: string,
    orderId: string,
    dto: CreateReviewRequestDto
  ): Promise<PublicReviewResponseDto> {
    return prisma.$transaction(async (tx) => {
      const customer = await this.getCustomerProfileOrThrow(tx, userId);

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          customerId: true,
          restaurantId: true,
          status: true,
          restaurantReview: { select: { id: true } },
        },
      });

      if (!order) {
        throw new NotFoundError("Order not found");
      }

      if (order.customerId !== customer.id) {
        throw new ForbiddenError("You can only review orders you placed");
      }

      if (order.status !== "DELIVERED") {
        throw new BadRequestError("Orders can only be reviewed after delivery");
      }

      if (order.restaurantReview) {
        throw new ConflictError("A restaurant review already exists for this order");
      }

      const created = await tx.restaurantReview.create({
        data: {
          orderId: order.id,
          customerId: customer.id,
          restaurantId: order.restaurantId,
          rating: dto.rating,
          comment: normalizeComment(dto.comment),
        },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      await this.recalculateRestaurantRating(tx, order.restaurantId);

      return serializePublicReview("RESTAURANT", created, customer.id);
    });
  }

  async createRiderReview(
    userId: string,
    orderId: string,
    dto: CreateReviewRequestDto
  ): Promise<PublicReviewResponseDto> {
    return prisma.$transaction(async (tx) => {
      const customer = await this.getCustomerProfileOrThrow(tx, userId);

      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          customerId: true,
          status: true,
          delivery: {
            select: {
              id: true,
              riderId: true,
            },
          },
          riderReview: { select: { id: true } },
        },
      });

      if (!order) {
        throw new NotFoundError("Order not found");
      }

      if (order.customerId !== customer.id) {
        throw new ForbiddenError("You can only review riders for orders you placed");
      }

      if (order.status !== "DELIVERED") {
        throw new BadRequestError("Riders can only be reviewed after order delivery");
      }

      if (!order.delivery || !order.delivery.riderId) {
        throw new BadRequestError("No rider was assigned to this delivery");
      }

      if (order.riderReview) {
        throw new ConflictError("A rider review already exists for this order");
      }

      const created = await tx.riderReview.create({
        data: {
          orderId: order.id,
          deliveryId: order.delivery.id,
          customerId: customer.id,
          riderId: order.delivery.riderId,
          rating: dto.rating,
          comment: normalizeComment(dto.comment),
        },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      await this.recalculateRiderRating(tx, order.delivery.riderId);

      return serializePublicReview("RIDER", created, customer.id);
    });
  }

  async updateRestaurantReview(
    userId: string,
    orderId: string,
    dto: UpdateReviewRequestDto
  ): Promise<PublicReviewResponseDto> {
    return prisma.$transaction(async (tx) => {
      const customer = await this.getCustomerProfileOrThrow(tx, userId);

      const existing = await tx.restaurantReview.findUnique({
        where: { orderId },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      if (!existing) {
        throw new NotFoundError("Restaurant review not found for this order");
      }

      if (existing.customerId !== customer.id) {
        throw new ForbiddenError("You can only edit your own reviews");
      }

      if (existing.moderationStatus === "HIDDEN") {
        throw new ForbiddenError("Hidden reviews cannot be edited");
      }

      if (existing.editCount >= 1) {
        throw new ConflictError("Reviews can only be edited once");
      }

      if (Date.now() - existing.createdAt.getTime() > EDIT_WINDOW_MS) {
        throw new BadRequestError("The 24-hour edit window for this review has expired");
      }

      const updated = await tx.restaurantReview.update({
        where: { id: existing.id },
        data: {
          ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
          ...(dto.comment !== undefined ? { comment: normalizeComment(dto.comment) } : {}),
          editCount: { increment: 1 },
        },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      await this.recalculateRestaurantRating(tx, existing.restaurantId);

      return serializePublicReview("RESTAURANT", updated, customer.id);
    });
  }

  async updateRiderReview(
    userId: string,
    orderId: string,
    dto: UpdateReviewRequestDto
  ): Promise<PublicReviewResponseDto> {
    return prisma.$transaction(async (tx) => {
      const customer = await this.getCustomerProfileOrThrow(tx, userId);

      const existing = await tx.riderReview.findUnique({
        where: { orderId },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      if (!existing) {
        throw new NotFoundError("Rider review not found for this order");
      }

      if (existing.customerId !== customer.id) {
        throw new ForbiddenError("You can only edit your own reviews");
      }

      if (existing.moderationStatus === "HIDDEN") {
        throw new ForbiddenError("Hidden reviews cannot be edited");
      }

      if (existing.editCount >= 1) {
        throw new ConflictError("Reviews can only be edited once");
      }

      if (Date.now() - existing.createdAt.getTime() > EDIT_WINDOW_MS) {
        throw new BadRequestError("The 24-hour edit window for this review has expired");
      }

      const updated = await tx.riderReview.update({
        where: { id: existing.id },
        data: {
          ...(dto.rating !== undefined ? { rating: dto.rating } : {}),
          ...(dto.comment !== undefined ? { comment: normalizeComment(dto.comment) } : {}),
          editCount: { increment: 1 },
        },
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
      });

      await this.recalculateRiderRating(tx, existing.riderId);

      return serializePublicReview("RIDER", updated, customer.id);
    });
  }

  async getOrderReviews(
    userId: string,
    userRole: string,
    orderId: string
  ): Promise<OrderReviewsResponseDto> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        customer: { select: { id: true, userId: true } },
        restaurant: {
          select: {
            id: true,
            name: true,
            staffMemberships: {
              where: { userId, status: "ACTIVE" },
              select: { id: true },
            },
          },
        },
        delivery: {
          select: {
            id: true,
            riderId: true,
            rider: {
              select: {
                id: true,
                userId: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        restaurantReview: {
          include: {
            customer: { select: { firstName: true, lastName: true } },
          },
        },
        riderReview: {
          include: {
            customer: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundError("Order not found");
    }

    const isCustomerOwner = order.customer.userId === userId;
    const isAssignedRider = order.delivery?.rider?.userId === userId;
    const isRestaurantStaff = order.restaurant.staffMemberships.length > 0;
    const isAdmin = userRole === "ADMIN";

    if (!isCustomerOwner && !isAssignedRider && !isRestaurantStaff && !isAdmin) {
      throw new ForbiddenError("You do not have permission to view reviews for this order");
    }

    const viewerCustomerId = isCustomerOwner ? order.customer.id : null;
    const isDelivered = order.status === "DELIVERED";
    const riderAssigned = Boolean(order.delivery?.riderId && order.delivery?.rider);
    const riderDisplayName = order.delivery?.rider
      ? formatCustomerDisplayName(
          order.delivery.rider.firstName,
          order.delivery.rider.lastName
        )
      : null;

    const visibleRestaurantReview =
      order.restaurantReview &&
      (order.restaurantReview.moderationStatus !== "HIDDEN" || isAdmin || isCustomerOwner)
        ? serializePublicReview("RESTAURANT", order.restaurantReview, viewerCustomerId)
        : null;

    const visibleRiderReview =
      order.riderReview &&
      (order.riderReview.moderationStatus !== "HIDDEN" || isAdmin || isCustomerOwner)
        ? serializePublicReview("RIDER", order.riderReview, viewerCustomerId)
        : null;

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: order.status,
      isDelivered,
      canReviewRestaurant: isCustomerOwner && isDelivered && !order.restaurantReview,
      canReviewRider: isCustomerOwner && isDelivered && riderAssigned && !order.riderReview,
      riderAssigned,
      riderDisplayName,
      restaurantName: order.restaurant.name,
      restaurantReview: visibleRestaurantReview,
      riderReview: visibleRiderReview,
    };
  }

  async listRestaurantReviews(
    restaurantId: string,
    query: ListReviewsQueryDto,
    options?: { includeFlagged?: boolean }
  ): Promise<PaginatedPublicReviewsResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, status: true, averageRating: true, ratingCount: true },
    });

    if (!restaurant || (!options?.includeFlagged && restaurant.status !== "ACTIVE")) {
      throw new NotFoundError("Restaurant not found");
    }

    const allowedStatuses: Array<"PUBLISHED" | "FLAGGED"> = options?.includeFlagged
      ? ["PUBLISHED", "FLAGGED"]
      : ["PUBLISHED"];

    const where: Prisma.RestaurantReviewWhereInput = {
      restaurantId,
      moderationStatus: { in: allowedStatuses },
      ...(query.rating !== undefined ? { rating: query.rating } : {}),
    };

    const [total, items, grouped] = await Promise.all([
      prisma.restaurantReview.count({ where }),
      prisma.restaurantReview.findMany({
        where,
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.restaurantReview.groupBy({
        by: ["rating"],
        where: { restaurantId, moderationStatus: "PUBLISHED" },
        _count: { rating: true },
      }),
    ]);

    const distribution = buildEmptyDistribution();
    for (const row of grouped) {
      const key = String(row.rating) as keyof RatingDistributionDto;
      if (key in distribution) {
        distribution[key] = row._count.rating;
      }
    }

    return {
      summary: {
        averageRating: Number(restaurant.averageRating ?? 0),
        ratingCount: restaurant.ratingCount ?? 0,
        distribution,
      },
      items: items.map((item) => serializePublicReview("RESTAURANT", item)),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async listRiderReviews(
    riderId: string,
    query: ListReviewsQueryDto
  ): Promise<PaginatedPublicReviewsResponseDto> {
    const rider = await prisma.riderProfile.findUnique({
      where: { id: riderId },
      select: { id: true, averageRating: true, ratingCount: true },
    });

    if (!rider) {
      throw new NotFoundError("Rider not found");
    }

    return this.buildRiderReviewsResponse(
      rider.id,
      Number(rider.averageRating ?? 0),
      rider.ratingCount ?? 0,
      query
    );
  }

  async getMyRiderReviews(
    userId: string,
    query: ListReviewsQueryDto
  ): Promise<PaginatedPublicReviewsResponseDto> {
    const rider = await prisma.riderProfile.findUnique({
      where: { userId },
      select: { id: true, averageRating: true, ratingCount: true },
    });

    if (!rider) {
      throw new ForbiddenError("Rider profile not found for this user");
    }

    return this.buildRiderReviewsResponse(
      rider.id,
      Number(rider.averageRating ?? 0),
      rider.ratingCount ?? 0,
      query
    );
  }

  private async buildRiderReviewsResponse(
    riderId: string,
    averageRating: number,
    ratingCount: number,
    query: ListReviewsQueryDto
  ): Promise<PaginatedPublicReviewsResponseDto> {
    const where: Prisma.RiderReviewWhereInput = {
      riderId,
      moderationStatus: "PUBLISHED",
      ...(query.rating !== undefined ? { rating: query.rating } : {}),
    };

    const [total, items, grouped] = await Promise.all([
      prisma.riderReview.count({ where }),
      prisma.riderReview.findMany({
        where,
        include: {
          customer: { select: { firstName: true, lastName: true } },
        },
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.riderReview.groupBy({
        by: ["rating"],
        where: { riderId, moderationStatus: "PUBLISHED" },
        _count: { rating: true },
      }),
    ]);

    const distribution = buildEmptyDistribution();
    for (const row of grouped) {
      const key = String(row.rating) as keyof RatingDistributionDto;
      if (key in distribution) {
        distribution[key] = row._count.rating;
      }
    }

    return {
      summary: {
        averageRating,
        ratingCount,
        distribution,
      },
      items: items.map((item) => serializePublicReview("RIDER", item)),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async listAdminReviews(
    query: AdminListReviewsQueryDto
  ): Promise<PaginatedAdminReviewsResponseDto> {
    const includeRestaurants = query.target === "ALL" || query.target === "RESTAURANT";
    const includeRiders = query.target === "ALL" || query.target === "RIDER";
    const search = query.search?.trim();

    const restaurantWhere: Prisma.RestaurantReviewWhereInput = {
      ...(query.moderationStatus ? { moderationStatus: query.moderationStatus } : {}),
      ...(query.rating !== undefined ? { rating: query.rating } : {}),
      ...(search
        ? {
            OR: [
              { comment: { contains: search, mode: "insensitive" } },
              { order: { orderNumber: { contains: search, mode: "insensitive" } } },
              { restaurant: { name: { contains: search, mode: "insensitive" } } },
              { customer: { firstName: { contains: search, mode: "insensitive" } } },
              { customer: { lastName: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const riderWhere: Prisma.RiderReviewWhereInput = {
      ...(query.moderationStatus ? { moderationStatus: query.moderationStatus } : {}),
      ...(query.rating !== undefined ? { rating: query.rating } : {}),
      ...(search
        ? {
            OR: [
              { comment: { contains: search, mode: "insensitive" } },
              { order: { orderNumber: { contains: search, mode: "insensitive" } } },
              { rider: { firstName: { contains: search, mode: "insensitive" } } },
              { rider: { lastName: { contains: search, mode: "insensitive" } } },
              { customer: { firstName: { contains: search, mode: "insensitive" } } },
              { customer: { lastName: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const maxTake = query.page * query.limit;

    const [restaurantTotal, restaurantItems, riderTotal, riderItems] = await Promise.all([
      includeRestaurants ? prisma.restaurantReview.count({ where: restaurantWhere }) : 0,
      includeRestaurants
        ? prisma.restaurantReview.findMany({
            where: restaurantWhere,
            include: {
              order: { select: { orderNumber: true } },
              customer: { select: { firstName: true, lastName: true } },
              restaurant: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: "desc" },
            take: maxTake,
          })
        : [],
      includeRiders ? prisma.riderReview.count({ where: riderWhere }) : 0,
      includeRiders
        ? prisma.riderReview.findMany({
            where: riderWhere,
            include: {
              order: { select: { orderNumber: true } },
              customer: { select: { firstName: true, lastName: true } },
              rider: { select: { id: true, firstName: true, lastName: true } },
            },
            orderBy: { createdAt: "desc" },
            take: maxTake,
          })
        : [],
    ]);

    const mappedRestaurants: AdminReviewResponseDto[] = restaurantItems.map((item) => ({
      id: item.id,
      targetType: "RESTAURANT",
      orderId: item.orderId,
      orderNumber: item.order.orderNumber,
      customerId: item.customerId,
      customerName: `${item.customer.firstName} ${item.customer.lastName}`.trim(),
      restaurantId: item.restaurant.id,
      restaurantName: item.restaurant.name,
      riderId: null,
      riderName: null,
      rating: item.rating,
      comment: item.comment,
      editCount: item.editCount,
      moderationStatus: item.moderationStatus,
      moderationNote: item.moderationNote ?? null,
      moderatedByUserId: item.moderatedByUserId ?? null,
      moderatedAt: item.moderatedAt ? item.moderatedAt.toISOString() : null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));

    const mappedRiders: AdminReviewResponseDto[] = riderItems.map((item) => ({
      id: item.id,
      targetType: "RIDER",
      orderId: item.orderId,
      orderNumber: item.order.orderNumber,
      customerId: item.customerId,
      customerName: `${item.customer.firstName} ${item.customer.lastName}`.trim(),
      restaurantId: null,
      restaurantName: null,
      riderId: item.rider.id,
      riderName: `${item.rider.firstName} ${item.rider.lastName}`.trim(),
      rating: item.rating,
      comment: item.comment,
      editCount: item.editCount,
      moderationStatus: item.moderationStatus,
      moderationNote: item.moderationNote ?? null,
      moderatedByUserId: item.moderatedByUserId ?? null,
      moderatedAt: item.moderatedAt ? item.moderatedAt.toISOString() : null,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));

    const combined = [...mappedRestaurants, ...mappedRiders].sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );

    const start = (query.page - 1) * query.limit;
    const paged = combined.slice(start, start + query.limit);

    const total = restaurantTotal + riderTotal;

    return {
      items: paged,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async moderateReview(
    adminUserId: string,
    targetType: ReviewTargetType,
    reviewId: string,
    dto: ModerateReviewRequestDto,
    auditContext?: { ipAddress?: string; userAgent?: string }
  ): Promise<AdminReviewResponseDto> {
    const moderatedAt = new Date();
    const normalizedNote = normalizeComment(dto.moderationNote);

    if (targetType === "RESTAURANT") {
      const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.restaurantReview.findUnique({
          where: { id: reviewId },
          include: {
            order: { select: { orderNumber: true } },
            customer: { select: { firstName: true, lastName: true } },
            restaurant: { select: { id: true, name: true } },
          },
        });

        if (!existing) {
          throw new NotFoundError("Restaurant review not found");
        }

        const updated = await tx.restaurantReview.update({
          where: { id: reviewId },
          data: {
            moderationStatus: dto.moderationStatus,
            moderationNote: normalizedNote,
            moderatedByUserId: adminUserId,
            moderatedAt,
          },
          include: {
            order: { select: { orderNumber: true } },
            customer: { select: { firstName: true, lastName: true } },
            restaurant: { select: { id: true, name: true } },
          },
        });

        await this.recalculateRestaurantRating(tx, existing.restaurantId);

        return { existing, updated };
      });

      await auditService.log({
        action: "UPDATE",
        entityType: "RestaurantReview",
        entityId: reviewId,
        actorUserId: adminUserId,
        before: {
          moderationStatus: result.existing.moderationStatus,
          moderationNote: result.existing.moderationNote,
        },
        after: {
          moderationStatus: result.updated.moderationStatus,
          moderationNote: result.updated.moderationNote,
        },
        metadata: {
          targetType: "RESTAURANT",
          orderId: result.updated.orderId,
          restaurantId: result.updated.restaurantId,
        },
        ipAddress: auditContext?.ipAddress,
        userAgent: auditContext?.userAgent,
      });

      const u = result.updated;
      return {
        id: u.id,
        targetType: "RESTAURANT",
        orderId: u.orderId,
        orderNumber: u.order.orderNumber,
        customerId: u.customerId,
        customerName: `${u.customer.firstName} ${u.customer.lastName}`.trim(),
        restaurantId: u.restaurant.id,
        restaurantName: u.restaurant.name,
        riderId: null,
        riderName: null,
        rating: u.rating,
        comment: u.comment,
        editCount: u.editCount,
        moderationStatus: u.moderationStatus,
        moderationNote: u.moderationNote ?? null,
        moderatedByUserId: u.moderatedByUserId ?? null,
        moderatedAt: u.moderatedAt ? u.moderatedAt.toISOString() : null,
        createdAt: u.createdAt.toISOString(),
        updatedAt: u.updatedAt.toISOString(),
      };
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.riderReview.findUnique({
        where: { id: reviewId },
        include: {
          order: { select: { orderNumber: true } },
          customer: { select: { firstName: true, lastName: true } },
          rider: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      if (!existing) {
        throw new NotFoundError("Rider review not found");
      }

      const updated = await tx.riderReview.update({
        where: { id: reviewId },
        data: {
          moderationStatus: dto.moderationStatus,
          moderationNote: normalizedNote,
          moderatedByUserId: adminUserId,
          moderatedAt,
        },
        include: {
          order: { select: { orderNumber: true } },
          customer: { select: { firstName: true, lastName: true } },
          rider: { select: { id: true, firstName: true, lastName: true } },
        },
      });

      await this.recalculateRiderRating(tx, existing.riderId);

      return { existing, updated };
    });

    await auditService.log({
      action: "UPDATE",
      entityType: "RiderReview",
      entityId: reviewId,
      actorUserId: adminUserId,
      before: {
        moderationStatus: result.existing.moderationStatus,
        moderationNote: result.existing.moderationNote,
      },
      after: {
        moderationStatus: result.updated.moderationStatus,
        moderationNote: result.updated.moderationNote,
      },
      metadata: {
        targetType: "RIDER",
        orderId: result.updated.orderId,
        riderId: result.updated.riderId,
      },
      ipAddress: auditContext?.ipAddress,
      userAgent: auditContext?.userAgent,
    });

    const u = result.updated;
    return {
      id: u.id,
      targetType: "RIDER",
      orderId: u.orderId,
      orderNumber: u.order.orderNumber,
      customerId: u.customerId,
      customerName: `${u.customer.firstName} ${u.customer.lastName}`.trim(),
      restaurantId: null,
      restaurantName: null,
      riderId: u.rider.id,
      riderName: `${u.rider.firstName} ${u.rider.lastName}`.trim(),
      rating: u.rating,
      comment: u.comment,
      editCount: u.editCount,
      moderationStatus: u.moderationStatus,
      moderationNote: u.moderationNote ?? null,
      moderatedByUserId: u.moderatedByUserId ?? null,
      moderatedAt: u.moderatedAt ? u.moderatedAt.toISOString() : null,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  }
}

export const reviewsService = new ReviewsService();
