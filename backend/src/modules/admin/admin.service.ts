import type {
  AuditLogWhereInput,
  CustomerProfileWhereInput,
  OrderWhereInput,
  PaymentWhereInput,
  RefundWhereInput,
  RestaurantWhereInput,
  RiderProfileWhereInput,
} from "../../generated/prisma/models.js";
import type { AuditAction, OrderStatus } from "../../generated/prisma/enums.js";
import { prisma } from "../../database/prisma.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import {
  BASE_DELIVERY_FEE_MINOR,
  DEFAULT_PLATFORM_FEE_MINOR,
  PER_KM_DELIVERY_FEE_MINOR,
  formatCurrency,
  isCustomerPlatformFeeEnabled,
} from "../../utils/money.js";
import { serializeOrder } from "../orders/orders.service.js";
import type { OrderResponseDto } from "../orders/dto/order.dto.js";
import { paymentsService } from "../payments/payments.service.js";
import { paystackService } from "../../integrations/paystack/paystack.service.js";
import { commissionService } from "../pricing/commission.service.js";
import {
  identityChangeValuesSchema,
  type IdentityChangeRequestResponseDto,
} from "../restaurants/dto/identity-change.dto.js";
import type {
  AdminCuisineResponseDto,
  AdminCustomerResponseDto,
  AdminGlobalCategoryResponseDto,
  AdminOverviewResponseDto,
  AdminPaymentResponseDto,
  AdminPricingConfigsResponseDto,
  AdminRefundResponseDto,
  AdminRestaurantResponseDto,
  AdminRiderResponseDto,
  ApproveIdentityChangeRequestDto,
  AuditLogResponseDto,
  CreateCuisineRequestDto,
  CreateGlobalCategoryRequestDto,
  ListAdminCustomersQueryDto,
  ListAdminOrdersQueryDto,
  ListAdminPaymentsQueryDto,
  ListAdminRefundsQueryDto,
  ListAdminRestaurantsQueryDto,
  ListAdminRidersQueryDto,
  ListAuditLogsQueryDto,
  ListIdentityChangeRequestsQueryDto,
  PlatformMetricsResponseDto,
  RejectIdentityChangeRequestDto,
  UpdateCuisineRequestDto,
  UpdateGlobalCategoryRequestDto,
  UpdateRestaurantStatusDto,
  UpdateRiderStatusByAdminDto,
  UpdateUserStatusByAdminDto,
} from "./dto/admin.dto.js";

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export class AdminService {
  async getMetrics(): Promise<PlatformMetricsResponseDto> {
    const [
      totalUsers,
      customers,
      riders,
      restaurantStaff,
      totalRestaurants,
      activeRestaurants,
      pendingRestaurants,
      totalOrders,
      deliveredOrders,
      cancelledOrders,
      pendingOrders,
      revenueAggregate,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "CUSTOMER" } }),
      prisma.user.count({ where: { role: "RIDER" } }),
      prisma.user.count({ where: { role: "RESTAURANT_STAFF" } }),
      prisma.restaurant.count(),
      prisma.restaurant.count({ where: { status: "ACTIVE" } }),
      prisma.restaurant.count({ where: { status: "PENDING_APPROVAL" } }),
      prisma.order.count(),
      prisma.order.count({ where: { status: "DELIVERED" } }),
      prisma.order.count({ where: { status: "CANCELLED" } }),
      prisma.order.count({ where: { status: "PENDING_PAYMENT" } }),
      prisma.order.aggregate({
        _sum: { totalAmount: true },
        where: { status: "DELIVERED" },
      }),
    ]);

    const gmvMinor = Math.round(Number(revenueAggregate._sum.totalAmount || 0) * 100);

    return {
      users: {
        total: totalUsers,
        customers,
        riders,
        restaurantStaff,
      },
      restaurants: {
        total: totalRestaurants,
        active: activeRestaurants,
        pendingApproval: pendingRestaurants,
      },
      orders: {
        total: totalOrders,
        delivered: deliveredOrders,
        cancelled: cancelledOrders,
        pending: pendingOrders,
        gmvMinor,
        gmvFormatted: formatCurrency(gmvMinor),
      },
    };
  }

  async getOverview(): Promise<AdminOverviewResponseDto> {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      metrics,
      totalRiders,
      activeRiders,
      onlineRiders,
      pendingKyc,
      totalRefunds,
      pendingOrProcessingRefunds,
      refundedAggregate,
      trendOrders,
    ] = await Promise.all([
      this.getMetrics(),
      prisma.riderProfile.count(),
      prisma.riderProfile.count({ where: { status: "ACTIVE" } }),
      prisma.riderProfile.count({ where: { status: "ACTIVE", isOnline: true } }),
      prisma.riderKycApplication.count({ where: { status: { in: ["PENDING", "UNDER_REVIEW"] } } }),
      prisma.refund.count(),
      prisma.refund.count({ where: { status: { in: ["REFUND_PENDING", "PROCESSING"] } } }),
      prisma.refund.aggregate({
        _sum: { amount: true },
        where: { status: "REFUNDED" },
      }),
      prisma.order.findMany({
        where: {
          createdAt: { gte: sevenDaysAgo },
          status: { notIn: ["PENDING_PAYMENT", "CANCELLED", "REJECTED"] },
        },
        select: { createdAt: true, totalAmount: true },
      }),
    ]);

    const refundedTotalMinor = Math.round(Number(refundedAggregate._sum.amount ?? 0) * 100);

    const trendMap = new Map<string, { ordersCount: number; gmvMinor: number }>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(sevenDaysAgo);
      d.setDate(sevenDaysAgo.getDate() + i);
      trendMap.set(d.toISOString().slice(0, 10), { ordersCount: 0, gmvMinor: 0 });
    }
    for (const ord of trendOrders) {
      const bucket = trendMap.get(ord.createdAt.toISOString().slice(0, 10));
      if (bucket) {
        bucket.ordersCount += 1;
        bucket.gmvMinor += Math.round(Number(ord.totalAmount) * 100);
      }
    }

    return {
      metrics,
      riders: {
        total: totalRiders,
        active: activeRiders,
        online: onlineRiders,
        pendingKyc,
      },
      refunds: {
        totalCount: totalRefunds,
        pendingOrProcessingCount: pendingOrProcessingRefunds,
        refundedTotalMinor,
        refundedTotalFormatted: formatCurrency(refundedTotalMinor),
      },
      dailyTrend: Array.from(trendMap.entries()).map(([date, val]) => ({
        date,
        ordersCount: val.ordersCount,
        gmvMinor: val.gmvMinor,
      })),
    };
  }

  async listRestaurants(query: ListAdminRestaurantsQueryDto): Promise<{
    items: AdminRestaurantResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: RestaurantWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.availability) where.availability = query.availability;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s, mode: "insensitive" } },
        { address: { contains: s, mode: "insensitive" } },
        { email: { contains: s, mode: "insensitive" } },
        { phone: { contains: s, mode: "insensitive" } },
      ];
    }

    const [total, restaurants] = await Promise.all([
      prisma.restaurant.count({ where }),
      prisma.restaurant.findMany({
        where,
        include: {
          owner: { select: { id: true, name: true, email: true, phone: true } },
          cuisines: { include: { cuisineCategory: true } },
          _count: { select: { staffMemberships: true, orders: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: "desc" }],
      }),
    ]);

    return {
      items: restaurants.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        logoUrl: r.logoUrl,
        coverImageUrl: r.coverImageUrl,
        phone: r.phone,
        email: r.email,
        address: r.address,
        placeId: r.placeId,
        latitude: Number(r.latitude),
        longitude: Number(r.longitude),
        maxDeliveryDistanceKm: Number(r.maxDeliveryDistanceKm),
        status: r.status,
        availability: r.availability,
        manualClosure: r.manualClosure,
        rejectionReason: r.rejectionReason,
        ownerUserId: r.ownerUserId,
        owner: r.owner,
        cuisines: r.cuisines.map((c) => c.cuisineCategory.name),
        staffCount: r._count.staffMemberships,
        ordersCount: r._count.orders,
        approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
        suspendedAt: r.suspendedAt ? r.suspendedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async updateRestaurantStatus(
    adminUserId: string,
    restaurantId: string,
    dto: UpdateRestaurantStatusDto,
  ): Promise<{ status: string }> {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
    if (!restaurant) throw new NotFoundError("Restaurant not found");

    const updateData: Record<string, unknown> = {
      status: dto.status,
    };

    if (dto.status === "ACTIVE") {
      updateData.approvedAt = new Date();
      updateData.approvedBy = adminUserId;
      updateData.availability = "OPEN";
      updateData.rejectionReason = null;
    } else if (dto.status === "REJECTED") {
      updateData.availability = "CLOSED";
      updateData.rejectionReason = dto.reason ?? null;
    } else if (dto.status === "SUSPENDED") {
      updateData.suspendedAt = new Date();
      updateData.suspendedBy = adminUserId;
      updateData.availability = "CLOSED";
    }

    const auditAction: AuditAction =
      dto.status === "ACTIVE"
        ? restaurant.status === "SUSPENDED"
          ? "UNSUSPEND"
          : "APPROVE"
        : dto.status === "SUSPENDED"
          ? "SUSPEND"
          : dto.status === "REJECTED"
            ? "REJECT"
            : "UPDATE";

    const updated = await prisma.$transaction(async (tx) => {
      const rest = await tx.restaurant.update({
        where: { id: restaurantId },
        data: updateData as Parameters<typeof tx.restaurant.update>[0]["data"],
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: auditAction,
          entityType: "Restaurant",
          entityId: restaurantId,
          before: { status: restaurant.status, availability: restaurant.availability },
          after: { status: rest.status, availability: rest.availability },
          metadata: { status: dto.status, reason: dto.reason ?? null },
        },
      });

      const activeMemberships = await tx.restaurantStaffMembership.findMany({
        where: { restaurantId, status: "ACTIVE" },
        select: { userId: true },
      });

      if (activeMemberships.length > 0) {
        const title =
          dto.status === "ACTIVE"
            ? "Restaurant Approved"
            : dto.status === "SUSPENDED"
              ? "Restaurant Suspended"
              : dto.status === "REJECTED"
                ? "Restaurant Application Rejected"
                : "Restaurant Status Updated";
        const message =
          dto.status === "ACTIVE"
            ? `${rest.name} has been approved and is now active on CHOVIA.`
            : dto.status === "REJECTED"
              ? `${rest.name} application was not approved${dto.reason ? `: ${dto.reason}` : "."}`
              : dto.status === "SUSPENDED"
                ? `${rest.name} has been suspended${dto.reason ? `: ${dto.reason}` : "."}`
                : `${rest.name} status changed to ${dto.status}.`;

        await tx.notification.createMany({
          data: activeMemberships.map((m) => ({
            userId: m.userId,
            type: "SYSTEM",
            title,
            message,
            data: { restaurantId, status: dto.status },
          })),
        });
      }

      return rest;
    });

    return { status: updated.status };
  }

  async listRiders(query: ListAdminRidersQueryDto): Promise<{
    items: AdminRiderResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: RiderProfileWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.isOnline !== undefined) where.isOnline = query.isOnline === "true";
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { firstName: { contains: s, mode: "insensitive" } },
        { lastName: { contains: s, mode: "insensitive" } },
        { operatingCity: { contains: s, mode: "insensitive" } },
        { user: { email: { contains: s, mode: "insensitive" } } },
        { user: { phone: { contains: s, mode: "insensitive" } } },
      ];
    }

    const [total, riders] = await Promise.all([
      prisma.riderProfile.count({ where }),
      prisma.riderProfile.findMany({
        where,
        include: {
          user: { select: { id: true, email: true, phone: true, status: true } },
          kycApplication: { select: { id: true, status: true } },
          _count: { select: { deliveries: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: riders.map((r) => ({
        id: r.id,
        userId: r.userId,
        firstName: r.firstName,
        lastName: r.lastName,
        email: r.user.email,
        phone: r.user.phone,
        userStatus: r.user.status,
        status: r.status,
        kycStatus: r.kycApplication?.status ?? null,
        kycApplicationId: r.kycApplication?.id ?? null,
        isOnline: r.isOnline,
        isAvailable: r.isAvailable,
        lastLatitude: r.lastLatitude !== null ? Number(r.lastLatitude) : null,
        lastLongitude: r.lastLongitude !== null ? Number(r.lastLongitude) : null,
        lastLocationUpdatedAt: r.lastLocationUpdatedAt
          ? r.lastLocationUpdatedAt.toISOString()
          : null,
        operatingCity: r.operatingCity,
        vehicleType: r.vehicleType,
        vehiclePlateNumber: r.vehiclePlateNumber,
        deliveriesCount: r._count.deliveries,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async updateRiderStatus(
    adminUserId: string,
    riderId: string,
    dto: UpdateRiderStatusByAdminDto,
  ): Promise<{ status: string }> {
    const rider = await prisma.riderProfile.findUnique({
      where: { id: riderId },
      include: { kycApplication: { select: { status: true } } },
    });
    if (!rider) throw new NotFoundError("Rider not found");

    if (dto.status === "ACTIVE" && rider.kycApplication?.status !== "APPROVED") {
      throw new BadRequestError("Rider cannot be set to ACTIVE before KYC application is APPROVED");
    }

    const auditAction: AuditAction =
      dto.status === "ACTIVE"
        ? rider.status === "SUSPENDED"
          ? "UNSUSPEND"
          : "APPROVE"
        : dto.status === "SUSPENDED" || dto.status === "DEACTIVATED"
          ? "SUSPEND"
          : "UPDATE";

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.riderProfile.update({
        where: { id: riderId },
        data: {
          status: dto.status,
          ...(dto.status !== "ACTIVE" ? { isOnline: false, isAvailable: false } : {}),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: auditAction,
          entityType: "RiderProfile",
          entityId: riderId,
          before: {
            status: rider.status,
            isOnline: rider.isOnline,
            isAvailable: rider.isAvailable,
          },
          after: { status: r.status, isOnline: r.isOnline, isAvailable: r.isAvailable },
          metadata: { status: dto.status, reason: dto.reason ?? null },
        },
      });

      if ("notification" in tx && tx.notification && typeof tx.notification.create === "function") {
        await tx.notification.create({
          data: {
            userId: rider.userId,
            type: "SYSTEM",
            title:
              dto.status === "ACTIVE"
                ? "Rider Account Activated"
                : dto.status === "SUSPENDED"
                  ? "Rider Account Suspended"
                  : "Rider Account Status Updated",
            message:
              dto.status === "ACTIVE"
                ? "Your CHOVIA rider profile is active and eligible to go online."
                : `Your rider profile status changed to ${dto.status}${dto.reason ? `: ${dto.reason}` : "."}`,
            data: { riderId, status: dto.status },
          },
        });
      }

      return r;
    });

    return { status: updated.status };
  }

  async listCustomers(query: ListAdminCustomersQueryDto): Promise<{
    items: AdminCustomerResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: CustomerProfileWhereInput = {};
    if (query.status) {
      where.user = { status: query.status };
    }
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { firstName: { contains: s, mode: "insensitive" } },
        { lastName: { contains: s, mode: "insensitive" } },
        { user: { email: { contains: s, mode: "insensitive" } } },
        { user: { phone: { contains: s, mode: "insensitive" } } },
      ];
    }

    const [total, customers] = await Promise.all([
      prisma.customerProfile.count({ where }),
      prisma.customerProfile.findMany({
        where,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              status: true,
              emailVerified: true,
              phoneVerifiedAt: true,
            },
          },
          _count: { select: { orders: true, addresses: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: customers.map((c) => ({
        id: c.id,
        userId: c.userId,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.user.email,
        phone: c.user.phone,
        userStatus: c.user.status,
        emailVerified: c.user.emailVerified,
        phoneVerified: Boolean(c.user.phoneVerifiedAt),
        ordersCount: c._count.orders,
        addressesCount: c._count.addresses,
        createdAt: c.createdAt.toISOString(),
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async updateUserStatus(
    adminUserId: string,
    targetUserId: string,
    dto: UpdateUserStatusByAdminDto,
  ): Promise<{ id: string; status: string }> {
    if (targetUserId === adminUserId) {
      throw new ForbiddenError("You cannot modify your own administrator account status");
    }

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { riderProfile: { select: { id: true } } },
    });
    if (!user) throw new NotFoundError("User not found");

    const updated = await prisma.$transaction(async (tx) => {
      const nextUser = await tx.user.update({
        where: { id: targetUserId },
        data: { status: dto.status },
      });

      if (dto.status !== "ACTIVE") {
        await tx.refreshToken.updateMany({
          where: { userId: targetUserId, revokedAt: null },
          data: { revokedAt: new Date() },
        });

        if (user.riderProfile) {
          await tx.riderProfile.update({
            where: { id: user.riderProfile.id },
            data: {
              status: dto.status === "SUSPENDED" ? "SUSPENDED" : "DEACTIVATED",
              isOnline: false,
              isAvailable: false,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: dto.status === "ACTIVE" ? "UNSUSPEND" : "SUSPEND",
          entityType: "User",
          entityId: targetUserId,
          before: { status: user.status, role: user.role },
          after: { status: nextUser.status, role: nextUser.role },
          metadata: { reason: dto.reason ?? null },
        },
      });

      return nextUser;
    });

    return { id: updated.id, status: updated.status };
  }

  async listCuisines(): Promise<AdminCuisineResponseDto[]> {
    const items = await prisma.cuisineCategory.findMany({
      include: { _count: { select: { restaurants: true } } },
      orderBy: { name: "asc" },
    });

    return items.map((c) => ({
      id: c.id,
      name: c.name,
      imageUrl: c.imageUrl ?? null,
      isActive: c.isActive,
      restaurantsCount: c._count.restaurants,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async createCuisine(
    adminUserId: string,
    dto: CreateCuisineRequestDto,
  ): Promise<AdminCuisineResponseDto> {
    const existing = await prisma.cuisineCategory.findFirst({
      where: { name: { equals: dto.name, mode: "insensitive" } },
    });
    if (existing) {
      throw new ConflictError(`Cuisine "${dto.name}" already exists`);
    }

    const created = await prisma.$transaction(async (tx) => {
      const c = await tx.cuisineCategory.create({
        data: {
          name: dto.name,
          imageUrl: dto.imageUrl ?? null,
          isActive: dto.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "CREATE",
          entityType: "CuisineCategory",
          entityId: c.id,
          after: { name: c.name, isActive: c.isActive, imageUrl: c.imageUrl },
        },
      });

      return c;
    });

    return {
      id: created.id,
      name: created.name,
      imageUrl: created.imageUrl ?? null,
      isActive: created.isActive,
      restaurantsCount: 0,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateCuisine(
    adminUserId: string,
    cuisineId: string,
    dto: UpdateCuisineRequestDto,
  ): Promise<AdminCuisineResponseDto> {
    const existing = await prisma.cuisineCategory.findUnique({ where: { id: cuisineId } });
    if (!existing) throw new NotFoundError("Cuisine not found");

    if (dto.name && dto.name.toLowerCase() !== existing.name.toLowerCase()) {
      const conflict = await prisma.cuisineCategory.findFirst({
        where: { name: { equals: dto.name, mode: "insensitive" }, id: { not: cuisineId } },
      });
      if (conflict) {
        throw new ConflictError(`Cuisine "${dto.name}" already exists`);
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const c = await tx.cuisineCategory.update({
        where: { id: cuisineId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { _count: { select: { restaurants: true } } },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "UPDATE",
          entityType: "CuisineCategory",
          entityId: cuisineId,
          before: { name: existing.name, isActive: existing.isActive, imageUrl: existing.imageUrl },
          after: { name: c.name, isActive: c.isActive, imageUrl: c.imageUrl },
        },
      });

      return c;
    });

    return {
      id: updated.id,
      name: updated.name,
      imageUrl: updated.imageUrl ?? null,
      isActive: updated.isActive,
      restaurantsCount: updated._count.restaurants,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async listGlobalCategories(kind?: "FOOD" | "DRINK"): Promise<AdminGlobalCategoryResponseDto[]> {
    const items = await prisma.globalCategory.findMany({
      ...(kind ? { where: { kind } } : {}),
      include: { _count: { select: { menuItems: true } } },
      orderBy: [{ kind: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });

    return items.map((cat) => ({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      kind: cat.kind,
      description: cat.description ?? null,
      imageUrl: cat.imageUrl ?? null,
      sortOrder: cat.sortOrder,
      isActive: cat.isActive,
      menuItemsCount: cat._count.menuItems,
      createdAt: cat.createdAt.toISOString(),
    }));
  }

  async createGlobalCategory(
    adminUserId: string,
    dto: CreateGlobalCategoryRequestDto,
  ): Promise<AdminGlobalCategoryResponseDto> {
    const slug = dto.slug || `${dto.kind.toLowerCase()}-${toSlug(dto.name)}`;

    const duplicate = await prisma.globalCategory.findFirst({
      where: {
        OR: [{ slug }, { kind: dto.kind, name: { equals: dto.name, mode: "insensitive" } }],
      },
    });
    if (duplicate) {
      throw new ConflictError(
        `Global category "${dto.name}" (${dto.kind}) or slug "${slug}" already exists`,
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const cat = await tx.globalCategory.create({
        data: {
          name: dto.name,
          slug,
          kind: dto.kind,
          description: dto.description ?? null,
          imageUrl: dto.imageUrl ?? null,
          sortOrder: dto.sortOrder,
          isActive: dto.isActive,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "CREATE",
          entityType: "GlobalCategory",
          entityId: cat.id,
          after: { name: cat.name, slug: cat.slug, kind: cat.kind, isActive: cat.isActive },
        },
      });

      return cat;
    });

    return {
      id: created.id,
      name: created.name,
      slug: created.slug,
      kind: created.kind,
      description: created.description ?? null,
      imageUrl: created.imageUrl ?? null,
      sortOrder: created.sortOrder,
      isActive: created.isActive,
      menuItemsCount: 0,
      createdAt: created.createdAt.toISOString(),
    };
  }

  async updateGlobalCategory(
    adminUserId: string,
    categoryId: string,
    dto: UpdateGlobalCategoryRequestDto,
  ): Promise<AdminGlobalCategoryResponseDto> {
    const existing = await prisma.globalCategory.findUnique({ where: { id: categoryId } });
    if (!existing) throw new NotFoundError("Global category not found");

    const nextName = dto.name ?? existing.name;
    const nextKind = dto.kind ?? existing.kind;
    const nextSlug = dto.slug ?? existing.slug;

    const duplicate = await prisma.globalCategory.findFirst({
      where: {
        id: { not: categoryId },
        OR: [
          { slug: nextSlug },
          { kind: nextKind, name: { equals: nextName, mode: "insensitive" } },
        ],
      },
    });
    if (duplicate) {
      throw new ConflictError("Another global category already uses that name or slug");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const cat = await tx.globalCategory.update({
        where: { id: categoryId },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
          ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: { _count: { select: { menuItems: true } } },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "UPDATE",
          entityType: "GlobalCategory",
          entityId: categoryId,
          before: {
            name: existing.name,
            slug: existing.slug,
            kind: existing.kind,
            isActive: existing.isActive,
          },
          after: { name: cat.name, slug: cat.slug, kind: cat.kind, isActive: cat.isActive },
        },
      });

      return cat;
    });

    return {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      kind: updated.kind,
      description: updated.description ?? null,
      imageUrl: updated.imageUrl ?? null,
      sortOrder: updated.sortOrder,
      isActive: updated.isActive,
      menuItemsCount: updated._count.menuItems,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async listOrders(query: ListAdminOrdersQueryDto): Promise<{
    items: OrderResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: OrderWhereInput = {};
    if (query.status) where.status = query.status as OrderStatus;
    if (query.restaurantId) where.restaurantId = query.restaurantId;
    if (query.paymentStatus) where.payment = { is: { status: query.paymentStatus } };
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { orderNumber: { contains: s, mode: "insensitive" } },
        { restaurant: { name: { contains: s, mode: "insensitive" } } },
        { customer: { firstName: { contains: s, mode: "insensitive" } } },
        { customer: { lastName: { contains: s, mode: "insensitive" } } },
      ];
    }

    const [total, orders] = await Promise.all([
      prisma.order.count({ where }),
      prisma.order.findMany({
        where,
        include: {
          items: true,
          restaurant: true,
          payment: true,
          statusHistory: true,
          customer: {
            select: {
              firstName: true,
              lastName: true,
              user: { select: { phone: true } },
            },
          },
          delivery: {
            select: {
              status: true,
              choviaCommission: true,
              riderEarnings: true,
              rider: { select: { firstName: true, lastName: true } },
            },
          },
          refunds: { select: { amount: true, status: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: orders.map(serializeOrder),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async listPayments(query: ListAdminPaymentsQueryDto): Promise<{
    items: AdminPaymentResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: PaymentWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { providerReference: { contains: s, mode: "insensitive" } },
        { order: { orderNumber: { contains: s, mode: "insensitive" } } },
        { order: { restaurant: { name: { contains: s, mode: "insensitive" } } } },
      ];
    }

    const [total, payments] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        include: {
          attempts: { orderBy: { attemptNumber: "asc" } },
          order: {
            include: {
              restaurant: { select: { name: true } },
              customer: { select: { firstName: true, lastName: true } },
              refunds: { select: { amount: true, status: true } },
            },
          },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: payments.map((p) => {
        const amountMinor = Math.round(Number(p.amount) * 100);
        let refundedAmountMinor = 0;
        let activeReservedRefundMinor = 0;
        for (const r of p.order.refunds) {
          const rMinor = Math.round(Number(r.amount) * 100);
          if (r.status === "REFUNDED") refundedAmountMinor += rMinor;
          else if (r.status === "REFUND_PENDING" || r.status === "PROCESSING") {
            activeReservedRefundMinor += rMinor;
          }
        }
        const remainingRefundableMinor =
          p.status === "SUCCESS"
            ? Math.max(0, amountMinor - refundedAmountMinor - activeReservedRefundMinor)
            : 0;
        const customerName = p.order.customer
          ? `${p.order.customer.firstName} ${p.order.customer.lastName}`.trim()
          : null;

        return {
          id: p.id,
          orderId: p.orderId,
          orderNumber: p.order.orderNumber,
          orderStatus: p.order.status,
          restaurantName: p.order.restaurant.name,
          customerName,
          provider: p.provider,
          providerReference: p.providerReference,
          amountMinor,
          amountFormatted: formatCurrency(amountMinor),
          currency: p.currency,
          status: p.status,
          refundedAmountMinor,
          activeReservedRefundMinor,
          remainingRefundableMinor,
          paidAt: p.paidAt ? p.paidAt.toISOString() : null,
          attempts: p.attempts.map((attempt) => ({
            reference: attempt.reference,
            attemptNumber: attempt.attemptNumber,
            status: attempt.status,
            amountMinor: Math.round(Number(attempt.amount) * 100),
            currency: attempt.currency,
            completedAt: attempt.completedAt?.toISOString() ?? null,
          })),
          createdAt: p.createdAt.toISOString(),
        };
      }),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async reconcilePayment(
    paymentId: string,
    adminUserId: string,
    reason: string,
  ): Promise<{ reconciled: boolean; status: string; reason?: string }> {
    const result = await paymentsService.reconcilePayment(paymentId);
    await prisma.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "OTHER",
        entityType: "Payment",
        entityId: paymentId,
        metadata: { reason, result },
      },
    });
    return result;
  }

  async reconcileWithdrawal(withdrawalId: string, adminUserId: string, reason: string) {
    const withdrawal = await prisma.withdrawalRequest.findUnique({ where: { id: withdrawalId } });
    if (!withdrawal) throw new NotFoundError("Withdrawal request not found");
    const transfer = await paystackService.verifyTransfer(withdrawal.reference);
    if (
      transfer.status === "success" ||
      transfer.status === "failed" ||
      transfer.status === "reversed"
    ) {
      const eventType = `transfer.${transfer.status}` as const;
      await paymentsService.handleTransferWebhook(eventType, {
        reference: transfer.reference,
        amount: transfer.amountMinor,
        currency: transfer.currency,
        status: transfer.status,
        ...(transfer.transferCode ? { transfer_code: transfer.transferCode } : {}),
        ...(transfer.providerId ? { id: transfer.providerId } : {}),
      });
    } else {
      await prisma.withdrawalRequest.updateMany({
        where: {
          id: withdrawal.id,
          status: { in: ["RESERVED", "PROCESSING", "RECONCILIATION_REQUIRED"] },
        },
        data: { status: "RECONCILIATION_REQUIRED" },
      });
    }
    const updated = await prisma.withdrawalRequest.findUniqueOrThrow({
      where: { id: withdrawal.id },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: adminUserId,
        action: "OTHER",
        entityType: "WithdrawalRequest",
        entityId: withdrawal.id,
        before: { status: withdrawal.status },
        after: { status: updated.status, providerStatus: transfer.status },
        metadata: {
          reason,
          reference: withdrawal.reference,
          amountMinor: Number(withdrawal.amountMinor),
          currency: withdrawal.currency,
        },
      },
    });
    return { id: updated.id, status: updated.status, providerStatus: transfer.status };
  }

  async listRefunds(query: ListAdminRefundsQueryDto): Promise<{
    items: AdminRefundResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: RefundWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.orderId) where.orderId = query.orderId;

    const [total, refunds] = await Promise.all([
      prisma.refund.count({ where }),
      prisma.refund.findMany({
        where,
        include: {
          order: { select: { orderNumber: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return {
      items: refunds.map((r) => {
        const amountMinor = Math.round(Number(r.amount) * 100);
        return {
          id: r.id,
          orderId: r.orderId,
          orderNumber: r.order.orderNumber,
          amountMinor,
          amountFormatted: formatCurrency(amountMinor),
          currency: r.currency,
          status: r.status,
          providerRefundId: r.providerRefundId,
          providerReference: r.providerReference,
          reason: r.reason,
          failureReason: r.failureReason,
          requestedAt: r.requestedAt.toISOString(),
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
        };
      }),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async getPricingConfigsReadOnly(): Promise<AdminPricingConfigsResponseDto> {
    const [commissions, deliveryPricing, defaultCommissionRateBps] = await Promise.all([
      prisma.commissionConfig.findMany({ orderBy: [{ status: "asc" }, { effectiveFrom: "desc" }] }),
      prisma.deliveryPricingConfig.findMany({
        orderBy: [{ status: "asc" }, { effectiveFrom: "desc" }],
      }),
      commissionService.getDefaultRateBps(),
    ]);

    return {
      readOnly: true,
      lockNotice:
        "Restaurant commission changes are versioned and apply only to orders created after their effective time; historical order snapshots are retained.",
      activeFormula: {
        baseDeliveryFeeMinor: BASE_DELIVERY_FEE_MINOR,
        perKmDeliveryFeeMinor: PER_KM_DELIVERY_FEE_MINOR,
        baseDeliveryRadiusKm: 2,
        platformFeeEnabled: isCustomerPlatformFeeEnabled(),
        platformFeePercent: 3,
        platformFeeMinimumMinor: DEFAULT_PLATFORM_FEE_MINOR,
        restaurantCommissionPercent: defaultCommissionRateBps / 100,
        deliveryCommissionPercent: 20,
      },
      commissions: commissions.map((c) => ({
        id: c.id,
        type: c.type,
        restaurantId: c.restaurantId,
        rateBps: c.rateBps,
        amount: Number(c.amount),
        status: c.status,
        effectiveFrom: c.effectiveFrom.toISOString(),
        effectiveTo: c.effectiveTo ? c.effectiveTo.toISOString() : null,
      })),
      deliveryPricing: deliveryPricing.map((d) => ({
        id: d.id,
        name: d.name,
        baseFeeMinor: Math.round(Number(d.baseFee) * 100),
        perKmFeeMinor: Math.round(Number(d.perKmFee) * 100),
        minimumFeeMinor: Math.round(Number(d.minimumFee) * 100),
        maximumFeeMinor: d.maximumFee ? Math.round(Number(d.maximumFee) * 100) : null,
        status: d.status,
        effectiveFrom: d.effectiveFrom.toISOString(),
        effectiveTo: d.effectiveTo ? d.effectiveTo.toISOString() : null,
      })),
    };
  }

  async listAuditLogs(query: ListAuditLogsQueryDto): Promise<{
    items: AuditLogResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: AuditLogWhereInput = {};
    if (query.entityType) where.entityType = query.entityType;
    if (query.entityId) where.entityId = query.entityId;
    if (query.action) where.action = query.action as AuditAction;

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { name: true } } },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const items = logs.map((l) => ({
      id: l.id,
      actorUserId: l.actorUserId,
      actorName: l.actor?.name || null,
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      before: l.before,
      after: l.after,
      metadata: l.metadata,
      createdAt: l.createdAt.toISOString(),
    }));

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async listIdentityChangeRequests(query: ListIdentityChangeRequestsQueryDto): Promise<{
    items: IdentityChangeRequestResponseDto[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const where: {
      status?: "PENDING" | "APPROVED" | "REJECTED";
      restaurantId?: string;
    } = {};
    if (query.status) where.status = query.status;
    if (query.restaurantId) where.restaurantId = query.restaurantId;

    const [total, items] = await Promise.all([
      prisma.restaurantIdentityChangeRequest.count({ where }),
      prisma.restaurantIdentityChangeRequest.findMany({
        where,
        include: {
          restaurant: { select: { name: true } },
          requestedBy: { select: { name: true } },
          reviewedBy: { select: { name: true } },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ createdAt: "desc" }],
      }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        restaurantId: item.restaurantId,
        restaurantName: item.restaurant.name,
        requestedByUserId: item.requestedByUserId,
        requestedByName: item.requestedBy.name,
        status: item.status,
        currentValues: (item.currentValues ?? {}) as Record<string, unknown>,
        proposedValues: (item.proposedValues ?? {}) as Record<string, unknown>,
        reason: item.reason,
        rejectionReason: item.rejectionReason,
        reviewedByUserId: item.reviewedByUserId,
        reviewedByName: item.reviewedBy?.name ?? null,
        reviewedAt: item.reviewedAt ? item.reviewedAt.toISOString() : null,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async approveIdentityChangeRequest(
    adminUserId: string,
    requestId: string,
    dto: ApproveIdentityChangeRequestDto,
  ): Promise<IdentityChangeRequestResponseDto> {
    const updated = await prisma.$transaction(async (tx) => {
      const request = await tx.restaurantIdentityChangeRequest.findUnique({
        where: { id: requestId },
        include: {
          restaurant: {
            include: {
              owner: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  phone: true,
                  emailVerified: true,
                  phoneVerifiedAt: true,
                },
              },
            },
          },
          requestedBy: { select: { name: true } },
        },
      });

      if (!request) {
        throw new NotFoundError("Identity change request not found");
      }
      if (request.status !== "PENDING") {
        throw new BadRequestError(`Identity change request has already been ${request.status}`);
      }

      const proposed = identityChangeValuesSchema.parse(request.proposedValues);
      const restaurant = request.restaurant;
      const owner = restaurant.owner;

      const beforeSnapshot = {
        restaurantName: restaurant.name,
        restaurantEmail: restaurant.email,
        restaurantPhone: restaurant.phone,
        ownerName: owner.name,
        ownerEmail: owner.email,
        ownerPhone: owner.phone,
      };

      const restaurantUpdate: Record<string, unknown> = {};
      if (proposed.restaurantName !== undefined) restaurantUpdate.name = proposed.restaurantName;
      if (proposed.restaurantEmail !== undefined) restaurantUpdate.email = proposed.restaurantEmail;
      if (proposed.restaurantPhone !== undefined) restaurantUpdate.phone = proposed.restaurantPhone;

      const userUpdate: Record<string, unknown> = {};
      const emailChanged = proposed.ownerEmail !== undefined && proposed.ownerEmail !== owner.email;
      const phoneChanged = proposed.ownerPhone !== undefined && proposed.ownerPhone !== owner.phone;

      if (emailChanged && proposed.ownerEmail) {
        const collision = await tx.user.findUnique({
          where: { email: proposed.ownerEmail },
          select: { id: true },
        });
        if (collision && collision.id !== owner.id) {
          throw new ConflictError(
            "Proposed owner email address is already used by another account",
          );
        }
        userUpdate.email = proposed.ownerEmail;
        userUpdate.emailVerified = false;
        userUpdate.emailVerifiedAt = null;
      }

      if (phoneChanged && proposed.ownerPhone) {
        const collision = await tx.user.findUnique({
          where: { phone: proposed.ownerPhone },
          select: { id: true },
        });
        if (collision && collision.id !== owner.id) {
          throw new ConflictError("Proposed owner phone number is already used by another account");
        }
        userUpdate.phone = proposed.ownerPhone;
        userUpdate.phoneVerifiedAt = null;
      }

      if (proposed.ownerName !== undefined) {
        userUpdate.name = proposed.ownerName;
      }

      const updatedRestaurant =
        Object.keys(restaurantUpdate).length > 0
          ? await tx.restaurant.update({
              where: { id: restaurant.id },
              data: restaurantUpdate as Parameters<typeof tx.restaurant.update>[0]["data"],
            })
          : restaurant;

      const updatedOwner =
        Object.keys(userUpdate).length > 0
          ? await tx.user.update({
              where: { id: owner.id },
              data: userUpdate as Parameters<typeof tx.user.update>[0]["data"],
              select: { id: true, name: true, email: true, phone: true },
            })
          : owner;

      const reviewedAt = new Date();
      const saved = await tx.restaurantIdentityChangeRequest.update({
        where: { id: request.id },
        data: {
          status: "APPROVED",
          reviewedByUserId: adminUserId,
          reviewedAt,
        },
        include: {
          restaurant: { select: { name: true } },
          requestedBy: { select: { name: true } },
          reviewedBy: { select: { name: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "APPROVE",
          entityType: "RestaurantIdentityChangeRequest",
          entityId: request.id,
          before: beforeSnapshot,
          after: {
            restaurantName: updatedRestaurant.name,
            restaurantEmail: updatedRestaurant.email,
            restaurantPhone: updatedRestaurant.phone,
            ownerName: updatedOwner.name,
            ownerEmail: updatedOwner.email,
            ownerPhone: updatedOwner.phone,
            ownerEmailVerificationReset: emailChanged,
            ownerPhoneVerificationReset: phoneChanged,
          },
          metadata: {
            restaurantId: restaurant.id,
            notes: dto.notes ?? null,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: request.requestedByUserId,
          type: "SYSTEM",
          title: "Identity Change Request Approved",
          message:
            emailChanged || phoneChanged
              ? `Your identity change request for ${updatedRestaurant.name} was approved. Please re-verify your updated contact details.`
              : `Your identity change request for ${updatedRestaurant.name} has been approved.`,
          data: {
            requestId: request.id,
            restaurantId: restaurant.id,
            status: "APPROVED",
          },
        },
      });

      return saved;
    });

    return {
      id: updated.id,
      restaurantId: updated.restaurantId,
      restaurantName: updated.restaurant.name,
      requestedByUserId: updated.requestedByUserId,
      requestedByName: updated.requestedBy.name,
      status: updated.status,
      currentValues: (updated.currentValues ?? {}) as Record<string, unknown>,
      proposedValues: (updated.proposedValues ?? {}) as Record<string, unknown>,
      reason: updated.reason,
      rejectionReason: updated.rejectionReason,
      reviewedByUserId: updated.reviewedByUserId,
      reviewedByName: updated.reviewedBy?.name ?? null,
      reviewedAt: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  async rejectIdentityChangeRequest(
    adminUserId: string,
    requestId: string,
    dto: RejectIdentityChangeRequestDto,
  ): Promise<IdentityChangeRequestResponseDto> {
    const updated = await prisma.$transaction(async (tx) => {
      const request = await tx.restaurantIdentityChangeRequest.findUnique({
        where: { id: requestId },
        include: {
          restaurant: { select: { id: true, name: true } },
        },
      });

      if (!request) {
        throw new NotFoundError("Identity change request not found");
      }
      if (request.status !== "PENDING") {
        throw new BadRequestError(`Identity change request has already been ${request.status}`);
      }

      const saved = await tx.restaurantIdentityChangeRequest.update({
        where: { id: request.id },
        data: {
          status: "REJECTED",
          rejectionReason: dto.reason,
          reviewedByUserId: adminUserId,
          reviewedAt: new Date(),
        },
        include: {
          restaurant: { select: { name: true } },
          requestedBy: { select: { name: true } },
          reviewedBy: { select: { name: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: adminUserId,
          action: "REJECT",
          entityType: "RestaurantIdentityChangeRequest",
          entityId: request.id,
          before: { status: "PENDING" },
          after: { status: "REJECTED", rejectionReason: dto.reason },
          metadata: { restaurantId: request.restaurantId },
        },
      });

      await tx.notification.create({
        data: {
          userId: request.requestedByUserId,
          type: "SYSTEM",
          title: "Identity Change Request Rejected",
          message: `Your identity change request for ${request.restaurant.name} was rejected: ${dto.reason}`,
          data: {
            requestId: request.id,
            restaurantId: request.restaurantId,
            status: "REJECTED",
          },
        },
      });

      return saved;
    });

    return {
      id: updated.id,
      restaurantId: updated.restaurantId,
      restaurantName: updated.restaurant.name,
      requestedByUserId: updated.requestedByUserId,
      requestedByName: updated.requestedBy.name,
      status: updated.status,
      currentValues: (updated.currentValues ?? {}) as Record<string, unknown>,
      proposedValues: (updated.proposedValues ?? {}) as Record<string, unknown>,
      reason: updated.reason,
      rejectionReason: updated.rejectionReason,
      reviewedByUserId: updated.reviewedByUserId,
      reviewedByName: updated.reviewedBy?.name ?? null,
      reviewedAt: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }
}

export const adminService = new AdminService();
