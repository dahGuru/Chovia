import type { FastifyRequest } from "fastify";
import "../types/auth.js";
import { ForbiddenError, UnauthorizedError } from "../common/errors/api-error.js";
import { prisma } from "../database/prisma.js";

export function authorize(allowedRoles: Array<"CUSTOMER" | "RESTAURANT_STAFF" | "RIDER" | "ADMIN">) {
  return async (request: FastifyRequest) => {
    if (!request.user) {
      throw new UnauthorizedError("Authentication required");
    }

    if (request.user.status !== "ACTIVE") {
      throw new ForbiddenError("Account is not active");
    }

    if (!allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError("You do not have permission to access this resource");
    }

    // Re-verify live database account status and role for administrative operations
    // so suspended or deactivated admins cannot continue using unexpired JWTs.
    if (request.user.role === "ADMIN") {
      const liveAdmin = await prisma.user.findUnique({
        where: { id: request.user.id },
        select: { role: true, status: true },
      });

      if (!liveAdmin || liveAdmin.role !== "ADMIN" || liveAdmin.status !== "ACTIVE") {
        throw new ForbiddenError("Administrator account is inactive or no longer authorized");
      }
    }
  };
}

export async function requireRestaurantStaff(request: FastifyRequest) {
  if (!request.user) {
    throw new UnauthorizedError("Authentication required");
  }

  if (request.user.status !== "ACTIVE") {
    throw new ForbiddenError("Account is not active");
  }

  if (request.user.role === "ADMIN") {
    const liveAdmin = await prisma.user.findUnique({
      where: { id: request.user.id },
      select: { role: true, status: true },
    });
    if (!liveAdmin || liveAdmin.role !== "ADMIN" || liveAdmin.status !== "ACTIVE") {
      throw new ForbiddenError("Administrator account is inactive or no longer authorized");
    }
    return;
  }

  if (request.user.role !== "RESTAURANT_STAFF") {
    throw new ForbiddenError("Only restaurant staff or administrators can perform this action");
  }

  const params = request.params as { restaurantId?: string; id?: string };
  const restaurantId = params.restaurantId || params.id;

  if (restaurantId) {
    const membership = await prisma.restaurantStaffMembership.findUnique({
      where: {
        userId_restaurantId: {
          userId: request.user.id,
          restaurantId,
        },
      },
    });

    if (!membership || membership.status !== "ACTIVE") {
      throw new ForbiddenError("You are not an active staff member of this restaurant");
    }
  }
}

export async function requireRestaurantOwner(request: FastifyRequest) {
  if (!request.user) {
    throw new UnauthorizedError("Authentication required");
  }

  if (request.user.status !== "ACTIVE") {
    throw new ForbiddenError("Account is not active");
  }

  if (request.user.role === "ADMIN") {
    const liveAdmin = await prisma.user.findUnique({
      where: { id: request.user.id },
      select: { role: true, status: true },
    });
    if (!liveAdmin || liveAdmin.role !== "ADMIN" || liveAdmin.status !== "ACTIVE") {
      throw new ForbiddenError("Administrator account is inactive or no longer authorized");
    }
    return;
  }

  if (request.user.role !== "RESTAURANT_STAFF") {
    throw new ForbiddenError("Only restaurant owners or administrators can perform this action");
  }

  const params = request.params as { restaurantId?: string; id?: string };
  const restaurantId = params.restaurantId || params.id;

  if (!restaurantId) {
    throw new ForbiddenError("Restaurant identifier is required for owner authorization");
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      ownerUserId: true,
      staffMemberships: {
        where: { userId: request.user.id },
        select: { status: true, role: true },
        take: 1,
      },
    },
  });

  const membership = restaurant?.staffMemberships[0];
  const isOwner =
    Boolean(restaurant && restaurant.ownerUserId === request.user.id) &&
    Boolean(membership && membership.status === "ACTIVE" && membership.role === "RESTAURANT_OWNER");

  if (!isOwner) {
    throw new ForbiddenError(
      "Only the restaurant owner can perform this action. Restaurant staff members do not have owner privileges."
    );
  }
}
