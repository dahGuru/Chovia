import { prisma } from "../../database/prisma.js";
import type { RestaurantWhereInput } from "../../generated/prisma/models.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../common/errors/api-error.js";
import { calculateHaversineDistanceKm } from "../../utils/geo.js";
import { locationService } from "../locations/location.service.js";
import type { MappingCapabilityProvider } from "../locations/providers/mapping-provider.interface.js";
import {
  DAY_OF_WEEK_VALUES,
  type ListRestaurantsQueryDto,
  type CreateRestaurantRequestDto,
  type UpdateRestaurantRequestDto,
  type UpdateAvailabilityRequestDto,
  type UpsertOperatingHoursRequestDto,
  type OperatingHourEntryDto,
  type RestaurantMetricsResponseDto,
  type RestaurantResponseDto,
  type PaginatedRestaurantsResponseDto,
} from "./dto/restaurant.dto.js";
import type {
  CreateIdentityChangeRequestDto,
  IdentityChangeRequestResponseDto,
} from "./dto/identity-change.dto.js";

interface RestaurantRecord {
  id: string;
  ownerUserId?: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  phone: string;
  email?: string | null;
  address: string;
  placeId?: string | null;
  placeProvider?: string | null;
  latitude: unknown;
  longitude: unknown;
  maxDeliveryDistanceKm: unknown;
  status: "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "SUSPENDED";
  availability: "OPEN" | "CLOSED" | "SUSPENDED";
  manualClosure?: boolean;
  rejectionReason?: string | null;
  averageRating?: unknown;
  ratingCount?: number;
  owner?: {
    id: string;
    name: string;
    email: string;
    phone: string;
  } | null;
  cuisines?: Array<{
    cuisineCategoryId?: string;
    cuisineCategory?: { id?: string; name: string } | null;
    name?: string;
  }>;
  operatingHours?: Array<{
    dayOfWeek: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
    isClosed: boolean;
    openTime: string | null;
    closeTime: string | null;
  }>;
  createdAt: Date | string;
}

function serializeRestaurant(
  restaurant: RestaurantRecord,
  userLocation?: { lat: number; lng: number },
  options?: {
    includeOwner?: boolean;
    membershipRole?: "RESTAURANT_OWNER" | "RESTAURANT_STAFF" | null;
  }
): RestaurantResponseDto {
  const lat = Number(restaurant.latitude);
  const lng = Number(restaurant.longitude);

  let distanceKm: number | undefined;
  if (userLocation) {
    distanceKm = calculateHaversineDistanceKm(
      userLocation.lat,
      userLocation.lng,
      lat,
      lng
    );
  }

  const cuisines = restaurant.cuisines
    ? restaurant.cuisines
        .map((c) => c.cuisineCategory?.name || c.name)
        .filter((name): name is string => typeof name === "string")
    : [];

  const cuisineIds = restaurant.cuisines
    ? restaurant.cuisines
        .map((c) => c.cuisineCategoryId || c.cuisineCategory?.id)
        .filter((cid): cid is string => typeof cid === "string")
    : undefined;

  const operatingHours = restaurant.operatingHours
    ? restaurant.operatingHours.map((oh) => ({
        dayOfWeek: oh.dayOfWeek,
        isClosed: oh.isClosed,
        openTime: oh.openTime,
        closeTime: oh.closeTime,
      }))
    : undefined;

  return {
    id: restaurant.id,
    name: restaurant.name,
    description: restaurant.description ?? null,
    logoUrl: restaurant.logoUrl ?? null,
    coverImageUrl: restaurant.coverImageUrl ?? null,
    phone: restaurant.phone,
    email: restaurant.email ?? null,
    address: restaurant.address,
    placeId: restaurant.placeId ?? null,
    placeProvider: restaurant.placeProvider ?? null,
    latitude: lat,
    longitude: lng,
    maxDeliveryDistanceKm: Number(restaurant.maxDeliveryDistanceKm),
    status: restaurant.status,
    availability: restaurant.availability,
    ...(restaurant.manualClosure !== undefined ? { manualClosure: restaurant.manualClosure } : {}),
    rejectionReason: restaurant.rejectionReason ?? null,
    averageRating: Number(restaurant.averageRating ?? 0),
    ratingCount: restaurant.ratingCount ?? 0,
    distanceKm,
    cuisines,
    ...(cuisineIds !== undefined ? { cuisineIds } : {}),
    ...(options?.includeOwner && restaurant.ownerUserId
      ? { ownerUserId: restaurant.ownerUserId }
      : {}),
    ...(options?.includeOwner && restaurant.owner ? { owner: restaurant.owner } : {}),
    ...(options?.membershipRole !== undefined
      ? { membershipRole: options.membershipRole }
      : {}),
    ...(operatingHours !== undefined ? { operatingHours } : {}),
    createdAt:
      restaurant.createdAt instanceof Date
        ? restaurant.createdAt.toISOString()
        : new Date(restaurant.createdAt).toISOString(),
  };
}

export class RestaurantsService {
  async list(
    query: ListRestaurantsQueryDto
  ): Promise<PaginatedRestaurantsResponseDto> {
    const where: RestaurantWhereInput = {
      status: "ACTIVE",
    };

    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: "insensitive" } },
        { description: { contains: query.search, mode: "insensitive" } },
        {
          cuisines: {
            some: {
              cuisineCategory: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
          },
        },
      ];
    }

    if (query.cuisineId) {
      where.cuisines = {
        some: { cuisineCategoryId: query.cuisineId },
      };
    }

    const userLoc =
      query.latitude !== undefined && query.longitude !== undefined
        ? { lat: query.latitude, lng: query.longitude }
        : undefined;

    if (userLoc && query.radiusKm) {
      const candidates = await prisma.restaurant.findMany({
        where,
        include: {
          cuisines: {
            include: { cuisineCategory: true },
          },
        },
        orderBy: { name: "asc" },
      });

      const filtered = candidates
        .map((r) => serializeRestaurant(r, userLoc))
        .filter((r) => r.distanceKm !== undefined && r.distanceKm !== null && r.distanceKm <= query.radiusKm);

      const total = filtered.length;
      const start = (query.page - 1) * query.limit;
      const items = filtered.slice(start, start + query.limit);

      return {
        items,
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit) || 1,
      };
    }

    const [total, rawRestaurants] = await Promise.all([
      prisma.restaurant.count({ where }),
      prisma.restaurant.findMany({
        where,
        include: {
          cuisines: {
            include: { cuisineCategory: true },
          },
        },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { name: "asc" },
      }),
    ]);

    const items = rawRestaurants.map((r) => serializeRestaurant(r, userLoc));

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit) || 1,
    };
  }

  async getById(id: string, userLocation?: { lat: number; lng: number }): Promise<RestaurantResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        cuisines: {
          include: { cuisineCategory: true },
        },
        operatingHours: true,
      },
    });

    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    return serializeRestaurant(restaurant, userLocation);
  }

  async listMine(userId: string, userRole: string): Promise<RestaurantResponseDto[]> {
    if (userRole !== "RESTAURANT_STAFF" && userRole !== "ADMIN") {
      throw new ForbiddenError("Only restaurant staff or administrators can access managed restaurants");
    }

    const memberships = await prisma.restaurantStaffMembership.findMany({
      where: {
        userId,
        status: "ACTIVE",
      },
      include: {
        restaurant: {
          include: {
            owner: {
              select: { id: true, name: true, email: true, phone: true },
            },
            cuisines: {
              include: { cuisineCategory: true },
            },
            operatingHours: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return memberships.map((m) =>
      serializeRestaurant(m.restaurant, undefined, {
        includeOwner: true,
        membershipRole: m.role,
      })
    );
  }

  async create(
    userId: string,
    userRole: string,
    dto: CreateRestaurantRequestDto
  ): Promise<RestaurantResponseDto> {
    if (userRole !== "RESTAURANT_STAFF" && userRole !== "ADMIN") {
      throw new ForbiddenError("Only restaurant partner accounts or administrators can register a restaurant");
    }

    if (dto.ownerUserId && dto.ownerUserId !== userId && userRole !== "ADMIN") {
      throw new ForbiddenError("Only administrators can create a restaurant on behalf of another owner");
    }

    const targetOwnerId = userRole === "ADMIN" && dto.ownerUserId ? dto.ownerUserId : userId;

    const ownerUser = await prisma.user.findUnique({
      where: { id: targetOwnerId },
      select: { id: true, role: true, status: true },
    });

    if (
      !ownerUser ||
      ownerUser.status !== "ACTIVE" ||
      (ownerUser.role !== "RESTAURANT_STAFF" && ownerUser.role !== "ADMIN")
    ) {
      throw new ForbiddenError("Target owner account is not authorized to own a restaurant");
    }

    const existingOwned = await prisma.restaurant.findUnique({
      where: { ownerUserId: targetOwnerId },
      select: { id: true, name: true },
    });
    if (existingOwned) {
      throw new ConflictError(
        `This owner account already owns "${existingOwned.name}". An owner can only own one restaurant on CHOVIA.`
      );
    }

    const validatedLocation = await locationService.validateLocationSelection({
      address: dto.address,
      latitude: dto.latitude,
      longitude: dto.longitude,
      placeId: dto.placeId ?? undefined,
      placeProvider: dto.placeProvider ?? undefined,
    });

    try {
      const created = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<RestaurantRecord[]>`
          INSERT INTO restaurants (id, "ownerUserId", name, description, phone, email, address, "placeId", "placeProvider", latitude, longitude, location, "maxDeliveryDistanceKm", status, availability, "manualClosure", "createdAt", "updatedAt")
          VALUES (
            gen_random_uuid(),
            ${targetOwnerId}::uuid,
            ${dto.name},
            ${dto.description ?? null},
            ${dto.phone},
            ${dto.email ?? null},
            ${validatedLocation.address},
            ${validatedLocation.placeId},
            ${validatedLocation.placeProvider},
            ${validatedLocation.latitude},
            ${validatedLocation.longitude},
            ST_SetSRID(ST_MakePoint(${validatedLocation.longitude}, ${validatedLocation.latitude}), 4326),
            ${dto.maxDeliveryDistanceKm},
            'PENDING_APPROVAL'::"RestaurantStatus",
            'CLOSED'::"RestaurantAvailability",
            false,
            NOW(),
            NOW()
          )
          RETURNING id, "ownerUserId", name, description, "logoUrl", "coverImageUrl", phone, email, address, "placeId", "placeProvider", latitude, longitude, "maxDeliveryDistanceKm", status, availability, "manualClosure", "rejectionReason", "createdAt", "updatedAt"
        `;

        const row = rows[0];
        if (!row) {
          throw new Error("Failed to insert restaurant");
        }

        await tx.restaurantStaffMembership.create({
          data: {
            userId: targetOwnerId,
            restaurantId: row.id,
            role: "RESTAURANT_OWNER",
            status: "ACTIVE",
          },
        });

        if (dto.cuisineIds?.length) {
          await tx.restaurantCuisine.createMany({
            data: dto.cuisineIds.map((cid) => ({
              restaurantId: row.id,
              cuisineCategoryId: cid,
            })),
          });
        }

        return tx.restaurant.findUniqueOrThrow({
          where: { id: row.id },
          include: {
            owner: { select: { id: true, name: true, email: true, phone: true } },
            cuisines: {
              include: { cuisineCategory: true },
            },
          },
        });
      });

      return serializeRestaurant(created, undefined, {
        includeOwner: true,
        membershipRole: "RESTAURANT_OWNER",
      });
    } catch (error) {
      const errCode = (error as { code?: string; meta?: { code?: string } })?.code ??
        (error as { meta?: { code?: string } })?.meta?.code;
      if (errCode === "P2002" || errCode === "23505") {
        throw new ConflictError("An owner account can only own one restaurant on CHOVIA.");
      }
      throw error;
    }
  }

  async update(
    id: string,
    userId: string,
    userRole: string,
    dto: UpdateRestaurantRequestDto
  ): Promise<RestaurantResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id },
      include: {
        owner: { select: { id: true, name: true, email: true, phone: true } },
      },
    });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    let callerMembershipRole: "RESTAURANT_OWNER" | "RESTAURANT_STAFF" | null = null;
    if (userRole !== "ADMIN") {
      const membership = await prisma.restaurantStaffMembership.findUnique({
        where: { userId_restaurantId: { userId, restaurantId: id } },
      });
      if (!membership || membership.status !== "ACTIVE") {
        throw new ForbiddenError("You are not an active member of this restaurant");
      }
      callerMembershipRole = membership.role;
      const isOwner =
        restaurant.ownerUserId === userId && membership.role === "RESTAURANT_OWNER";

      const nameChanged = dto.name !== undefined && dto.name !== restaurant.name;
      const phoneChanged = dto.phone !== undefined && dto.phone !== restaurant.phone;
      const emailChanged =
        dto.email !== undefined && (dto.email ?? null) !== (restaurant.email ?? null);

      if (nameChanged || phoneChanged || emailChanged) {
        throw new ForbiddenError(
          "Protected restaurant identity fields (name, email, phone) cannot be edited directly. Only the restaurant owner can request an admin-reviewed identity change."
        );
      }

      if (
        !isOwner &&
        (dto.address !== undefined ||
          dto.placeId !== undefined ||
          dto.latitude !== undefined ||
          dto.longitude !== undefined ||
          dto.maxDeliveryDistanceKm !== undefined)
      ) {
        throw new ForbiddenError(
          "Only the restaurant owner can update store location or delivery radius settings."
        );
      }
    }

    const hasLat = dto.latitude !== undefined;
    const hasLng = dto.longitude !== undefined;
    if (hasLat !== hasLng) {
      throw new BadRequestError(
        "Both latitude and longitude must be provided together when updating location"
      );
    }

    let validatedLocation:
      | {
          address: string;
          latitude: number;
          longitude: number;
          placeId: string | null;
          placeProvider: MappingCapabilityProvider | null;
        }
      | undefined;

    if (dto.latitude !== undefined && dto.longitude !== undefined) {
      validatedLocation = await locationService.validateLocationSelection({
        address: dto.address ?? restaurant.address,
        latitude: dto.latitude,
        longitude: dto.longitude,
        placeId: dto.placeId ?? undefined,
        placeProvider: dto.placeProvider ?? undefined,
      });
    } else if (dto.address !== undefined && dto.address !== restaurant.address) {
      validatedLocation = await locationService.validateLocationSelection({
        address: dto.address,
        latitude: Number(restaurant.latitude),
        longitude: Number(restaurant.longitude),
        placeId: dto.placeId ?? restaurant.placeId ?? undefined,
        placeProvider:
          dto.placeProvider ??
          (restaurant.placeProvider as MappingCapabilityProvider | null) ??
          undefined,
      });
    }

    const updateData: Record<string, unknown> = {};
    if (userRole === "ADMIN") {
      if (dto.name !== undefined) updateData.name = dto.name;
      if (dto.phone !== undefined) updateData.phone = dto.phone;
      if (dto.email !== undefined) updateData.email = dto.email;
    }
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.logoUrl !== undefined) updateData.logoUrl = dto.logoUrl;
    if (dto.coverImageUrl !== undefined) updateData.coverImageUrl = dto.coverImageUrl;
    if (validatedLocation) {
      updateData.address = validatedLocation.address;
      updateData.placeId = validatedLocation.placeId;
      updateData.placeProvider = validatedLocation.placeProvider;
      updateData.latitude = validatedLocation.latitude;
      updateData.longitude = validatedLocation.longitude;
    }
    if (dto.maxDeliveryDistanceKm !== undefined) {
      updateData.maxDeliveryDistanceKm = dto.maxDeliveryDistanceKm;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(updateData).length > 0) {
        await tx.restaurant.update({
          where: { id },
          data: updateData as Parameters<typeof tx.restaurant.update>[0]["data"],
        });
      }

      if (validatedLocation) {
        await tx.$executeRaw`
          UPDATE restaurants
          SET location = ST_SetSRID(ST_MakePoint(${validatedLocation.longitude}, ${validatedLocation.latitude}), 4326)
          WHERE id = ${id}::uuid
        `;
      }

      if (dto.cuisineIds !== undefined) {
        await tx.restaurantCuisine.deleteMany({
          where: { restaurantId: id },
        });
        if (dto.cuisineIds.length > 0) {
          await tx.restaurantCuisine.createMany({
            data: dto.cuisineIds.map((cuisineCategoryId) => ({
              restaurantId: id,
              cuisineCategoryId,
            })),
          });
        }
      }

      return tx.restaurant.findUniqueOrThrow({
        where: { id },
        include: {
          owner: { select: { id: true, name: true, email: true, phone: true } },
          cuisines: {
            include: { cuisineCategory: true },
          },
        },
      });
    });

    return serializeRestaurant(updated, undefined, {
      includeOwner: true,
      membershipRole: callerMembershipRole,
    });
  }

  async updateAvailability(
    id: string,
    userRole: string,
    dto: UpdateAvailabilityRequestDto
  ): Promise<RestaurantResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({ where: { id } });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    if (dto.availability === "SUSPENDED" && userRole !== "ADMIN") {
      throw new ForbiddenError("Only administrators can set restaurant availability to SUSPENDED");
    }

    if (dto.availability === "OPEN" && restaurant.status !== "ACTIVE") {
      throw new BadRequestError(
        `Restaurant cannot be opened while status is ${restaurant.status}. Wait for admin approval or activation.`
      );
    }

    const updated = await prisma.restaurant.update({
      where: { id },
      data: {
        availability: dto.availability,
        manualClosure: dto.manualClosure ?? restaurant.manualClosure,
      },
      include: {
        cuisines: { include: { cuisineCategory: true } },
        operatingHours: true,
      },
    });

    return serializeRestaurant(updated);
  }

  async getOperatingHours(restaurantId: string): Promise<OperatingHourEntryDto[]> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true },
    });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    const rows = await prisma.operatingHours.findMany({
      where: { restaurantId },
    });
    const byDay = new Map(rows.map((r) => [r.dayOfWeek, r]));

    return DAY_OF_WEEK_VALUES.map((day) => {
      const found = byDay.get(day);
      if (found) {
        return {
          dayOfWeek: day,
          isClosed: found.isClosed,
          openTime: found.openTime,
          closeTime: found.closeTime,
        };
      }
      return {
        dayOfWeek: day,
        isClosed: false,
        openTime: "08:00",
        closeTime: "21:00",
      };
    });
  }

  async upsertOperatingHours(
    restaurantId: string,
    dto: UpsertOperatingHoursRequestDto
  ): Promise<OperatingHourEntryDto[]> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true },
    });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    await prisma.$transaction(async (tx) => {
      for (const entry of dto.hours) {
        await tx.operatingHours.upsert({
          where: {
            restaurantId_dayOfWeek: {
              restaurantId,
              dayOfWeek: entry.dayOfWeek,
            },
          },
          create: {
            restaurantId,
            dayOfWeek: entry.dayOfWeek,
            isClosed: entry.isClosed,
            openTime: entry.isClosed ? null : (entry.openTime ?? null),
            closeTime: entry.isClosed ? null : (entry.closeTime ?? null),
          },
          update: {
            isClosed: entry.isClosed,
            openTime: entry.isClosed ? null : (entry.openTime ?? null),
            closeTime: entry.isClosed ? null : (entry.closeTime ?? null),
          },
        });
      }
    });

    return this.getOperatingHours(restaurantId);
  }

  async getMetrics(restaurantId: string): Promise<RestaurantMetricsResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, name: true, status: true, availability: true },
    });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sevenDaysAgo = new Date(startOfToday);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

    const [
      statusCounts,
      todayOrders,
      completedFinancials,
      refundedAggregate,
      recentTrendOrders,
    ] = await Promise.all([
      prisma.order.groupBy({
        by: ["status"],
        where: { restaurantId },
        _count: { _all: true },
      }),
      prisma.order.findMany({
        where: {
          restaurantId,
          createdAt: { gte: startOfToday },
          status: { notIn: ["PENDING_PAYMENT", "CANCELLED", "REJECTED"] },
        },
        select: { subtotal: true },
      }),
      prisma.order.aggregate({
        where: { restaurantId, status: "DELIVERED" },
        _count: { _all: true },
        _sum: { subtotal: true, restaurantCommission: true },
      }),
      prisma.refund.aggregate({
        where: {
          status: "REFUNDED",
          order: { restaurantId },
        },
        _sum: { amount: true },
      }),
      prisma.order.findMany({
        where: {
          restaurantId,
          createdAt: { gte: sevenDaysAgo },
          status: { notIn: ["PENDING_PAYMENT", "CANCELLED", "REJECTED"] },
        },
        select: { createdAt: true, subtotal: true },
      }),
    ]);

    const countMap = new Map<string, number>();
    for (const row of statusCounts) {
      countMap.set(row.status, row._count._all);
    }

    const todayGrossRevenueMinor = todayOrders.reduce(
      (sum, o) => sum + Math.round(Number(o.subtotal) * 100),
      0
    );

    const grossSubtotalMinor = Math.round(Number(completedFinancials._sum.subtotal ?? 0) * 100);
    const totalCommissionMinor = Math.round(
      Number(completedFinancials._sum.restaurantCommission ?? 0) * 100
    );
    const totalRefundedMinor = Math.round(Number(refundedAggregate._sum.amount ?? 0) * 100);

    const trendMap = new Map<string, { ordersCount: number; grossRevenueMinor: number }>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(sevenDaysAgo);
      d.setDate(sevenDaysAgo.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      trendMap.set(key, { ordersCount: 0, grossRevenueMinor: 0 });
    }
    for (const ord of recentTrendOrders) {
      const key = ord.createdAt.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (bucket) {
        bucket.ordersCount += 1;
        bucket.grossRevenueMinor += Math.round(Number(ord.subtotal) * 100);
      }
    }

    return {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      status: restaurant.status,
      availability: restaurant.availability,
      todayOrdersCount: todayOrders.length,
      todayGrossRevenueMinor,
      countsByStatus: {
        confirmed: (countMap.get("CONFIRMED") ?? 0) + (countMap.get("PENDING") ?? 0),
        preparing: countMap.get("PREPARING") ?? 0,
        ready: countMap.get("READY") ?? 0,
        assigned: countMap.get("ASSIGNED") ?? 0,
        outForDelivery: countMap.get("OUT_FOR_DELIVERY") ?? 0,
        delivered: countMap.get("DELIVERED") ?? 0,
        cancelled: countMap.get("CANCELLED") ?? 0,
        rejected: countMap.get("REJECTED") ?? 0,
      },
      financialSummary: {
        completedOrdersCount: completedFinancials._count._all,
        grossSubtotalMinor,
        totalCommissionMinor,
        estimatedNetAfterCommissionMinor: Math.max(0, grossSubtotalMinor - totalCommissionMinor),
        totalRefundedMinor,
        disclaimer:
          "Reflects gross menu subtotal and recorded platform commission deductions on delivered orders. Does not represent confirmed bank payout settlements.",
      },
      dailyTrend: Array.from(trendMap.entries()).map(([date, val]) => ({
        date,
        ordersCount: val.ordersCount,
        grossRevenueMinor: val.grossRevenueMinor,
      })),
    };
  }

  async requestIdentityChange(
    restaurantId: string,
    userId: string,
    dto: CreateIdentityChangeRequestDto
  ): Promise<IdentityChangeRequestResponseDto> {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: {
        owner: { select: { id: true, name: true, email: true, phone: true } },
        staffMemberships: {
          where: { userId },
          select: { status: true, role: true },
          take: 1,
        },
      },
    });
    if (!restaurant) {
      throw new NotFoundError("Restaurant not found");
    }

    const membership = restaurant.staffMemberships[0];
    if (
      restaurant.ownerUserId !== userId ||
      !membership ||
      membership.status !== "ACTIVE" ||
      membership.role !== "RESTAURANT_OWNER"
    ) {
      throw new ForbiddenError("Only the restaurant owner can request protected identity changes");
    }

    const pendingExisting = await prisma.restaurantIdentityChangeRequest.findFirst({
      where: { restaurantId, status: "PENDING" },
      select: { id: true },
    });
    if (pendingExisting) {
      throw new ConflictError(
        "An identity change request is already pending admin review for this restaurant"
      );
    }

    const currentValues = {
      restaurantName: restaurant.name,
      restaurantEmail: restaurant.email ?? null,
      restaurantPhone: restaurant.phone,
      ownerName: restaurant.owner.name,
      ownerEmail: restaurant.owner.email,
      ownerPhone: restaurant.owner.phone,
    };

    const proposed = dto.proposedValues;
    const hasActualDiff =
      (proposed.restaurantName !== undefined && proposed.restaurantName !== currentValues.restaurantName) ||
      (proposed.restaurantEmail !== undefined && proposed.restaurantEmail !== currentValues.restaurantEmail) ||
      (proposed.restaurantPhone !== undefined && proposed.restaurantPhone !== currentValues.restaurantPhone) ||
      (proposed.ownerName !== undefined && proposed.ownerName !== currentValues.ownerName) ||
      (proposed.ownerEmail !== undefined && proposed.ownerEmail !== currentValues.ownerEmail) ||
      (proposed.ownerPhone !== undefined && proposed.ownerPhone !== currentValues.ownerPhone);

    if (!hasActualDiff) {
      throw new BadRequestError(
        "Proposed identity values must differ from the current restaurant or owner record"
      );
    }

    if (proposed.ownerEmail && proposed.ownerEmail !== currentValues.ownerEmail) {
      const existingEmailUser = await prisma.user.findUnique({
        where: { email: proposed.ownerEmail },
        select: { id: true },
      });
      if (existingEmailUser && existingEmailUser.id !== restaurant.owner.id) {
        throw new ConflictError("The proposed owner email address is already registered to another user");
      }
    }

    if (proposed.ownerPhone && proposed.ownerPhone !== currentValues.ownerPhone) {
      const existingPhoneUser = await prisma.user.findUnique({
        where: { phone: proposed.ownerPhone },
        select: { id: true },
      });
      if (existingPhoneUser && existingPhoneUser.id !== restaurant.owner.id) {
        throw new ConflictError("The proposed owner phone number is already registered to another user");
      }
    }

    try {
      const created = await prisma.restaurantIdentityChangeRequest.create({
        data: {
          restaurantId,
          requestedByUserId: userId,
          status: "PENDING",
          currentValues,
          proposedValues: proposed,
          reason: dto.reason,
        },
        include: {
          restaurant: { select: { name: true } },
          requestedBy: { select: { name: true } },
          reviewedBy: { select: { name: true } },
        },
      });

      return {
        id: created.id,
        restaurantId: created.restaurantId,
        restaurantName: created.restaurant.name,
        requestedByUserId: created.requestedByUserId,
        requestedByName: created.requestedBy.name,
        status: created.status,
        currentValues: (created.currentValues ?? {}) as Record<string, unknown>,
        proposedValues: (created.proposedValues ?? {}) as Record<string, unknown>,
        reason: created.reason,
        rejectionReason: created.rejectionReason,
        reviewedByUserId: created.reviewedByUserId,
        reviewedByName: created.reviewedBy?.name ?? null,
        reviewedAt: created.reviewedAt ? created.reviewedAt.toISOString() : null,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      };
    } catch (error) {
      const errCode = (error as { code?: string; meta?: { code?: string } })?.code ??
        (error as { meta?: { code?: string } })?.meta?.code;
      if (errCode === "P2002" || errCode === "23505") {
        throw new ConflictError(
          "An identity change request is already pending admin review for this restaurant"
        );
      }
      throw error;
    }
  }

  async listIdentityChangeRequests(
    restaurantId: string
  ): Promise<IdentityChangeRequestResponseDto[]> {
    const requests = await prisma.restaurantIdentityChangeRequest.findMany({
      where: { restaurantId },
      include: {
        restaurant: { select: { name: true } },
        requestedBy: { select: { name: true } },
        reviewedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return requests.map((item) => ({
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
    }));
  }
}

export const restaurantsService = new RestaurantsService();
