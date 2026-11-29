import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { restaurantsService } from "./restaurants.service.js";
import {
  listRestaurantsQuerySchema,
  createRestaurantRequestSchema,
  updateRestaurantRequestSchema,
  updateAvailabilityRequestSchema,
  upsertOperatingHoursRequestSchema,
  operatingHourEntrySchema,
  restaurantMetricsResponseSchema,
  restaurantResponseSchema,
  paginatedRestaurantsResponseSchema,
} from "./dto/restaurant.dto.js";
import { authorize, requireRestaurantOwner, requireRestaurantStaff } from "../../plugins/auth-guard.js";
import {
  createIdentityChangeRequestSchema,
  identityChangeRequestResponseSchema,
} from "./dto/identity-change.dto.js";

export const restaurantsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/",
    {
      schema: {
        description: "List approved active restaurants with optional location and cuisine filters",
        tags: ["Restaurants"],
        querystring: listRestaurantsQuerySchema,
        response: {
          200: paginatedRestaurantsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listRestaurantsQuerySchema.parse(request.query);
      const result = await restaurantsService.list(query);
      return reply.status(200).send(result);
    }
  );

  fastify.get(
    "/mine",
    {
      preHandler: [fastify.authenticate, authorize(["RESTAURANT_STAFF", "ADMIN"])],
      schema: {
        description: "List restaurants the authenticated staff user or admin is authorized to manage (including pending applications)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        response: {
          200: z.array(restaurantResponseSchema),
        },
      },
    },
    async (request, reply) => {
      const result = await restaurantsService.listMine(request.user.id, request.user.role);
      return reply.status(200).send(result);
    }
  );

  fastify.get(
    "/:id",
    {
      schema: {
        description: "Get detailed restaurant information by ID",
        tags: ["Restaurants"],
        params: z.object({ id: z.string().uuid() }),
        querystring: z.object({
          lat: z.string().optional(),
          lng: z.string().optional(),
        }),
        response: {
          200: restaurantResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const q = request.query as { lat?: string; lng?: string };
      const parsedLat = q.lat !== undefined ? Number.parseFloat(q.lat) : Number.NaN;
      const parsedLng = q.lng !== undefined ? Number.parseFloat(q.lng) : Number.NaN;
      const userLoc =
        Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
          ? { lat: parsedLat, lng: parsedLng }
          : undefined;

      const result = await restaurantsService.getById(id, userLoc);
      return reply.status(200).send(result);
    }
  );

  fastify.post(
    "/",
    {
      preHandler: [fastify.authenticate, authorize(["RESTAURANT_STAFF", "ADMIN"])],
      schema: {
        description: "Register a new restaurant application (RESTAURANT_STAFF or ADMIN only)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        body: createRestaurantRequestSchema,
        response: {
          201: restaurantResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const body = createRestaurantRequestSchema.parse(request.body);
      const result = await restaurantsService.create(request.user.id, request.user.role, body);
      return reply.status(201).send(result);
    }
  );

  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "Update restaurant details (Owner/Staff/Admin with role-based field restrictions)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateRestaurantRequestSchema,
        response: {
          200: restaurantResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateRestaurantRequestSchema.parse(request.body);
      const result = await restaurantsService.update(
        id,
        request.user.id,
        request.user.role,
        body
      );
      return reply.status(200).send(result);
    }
  );

  fastify.patch(
    "/:id/availability",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "Update restaurant open/closed status (Staff or Admin only)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateAvailabilityRequestSchema,
        response: {
          200: restaurantResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateAvailabilityRequestSchema.parse(request.body);
      const result = await restaurantsService.updateAvailability(id, request.user.role, body);
      return reply.status(200).send(result);
    }
  );

  fastify.get(
    "/:id/operating-hours",
    {
      schema: {
        description: "Get weekly operating hours for a restaurant",
        tags: ["Restaurants"],
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: z.array(operatingHourEntrySchema),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const hours = await restaurantsService.getOperatingHours(id);
      return reply.status(200).send(hours);
    }
  );

  fastify.put(
    "/:id/operating-hours",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "Upsert weekly operating hours for a restaurant (Staff or Admin only)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: upsertOperatingHoursRequestSchema,
        response: {
          200: z.array(operatingHourEntrySchema),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = upsertOperatingHoursRequestSchema.parse(request.body);
      const hours = await restaurantsService.upsertOperatingHours(id, body);
      return reply.status(200).send(hours);
    }
  );

  fastify.get(
    "/:id/metrics",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "Get operational dashboard metrics and financial summary for a restaurant",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: restaurantMetricsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const metrics = await restaurantsService.getMetrics(id);
      return reply.status(200).send(metrics);
    }
  );

  fastify.post(
    "/:id/identity-change-requests",
    {
      preHandler: [fastify.authenticate, requireRestaurantOwner],
      schema: {
        description:
          "Submit an admin-reviewed change request for protected restaurant or owner identity fields (Owner only)",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: createIdentityChangeRequestSchema,
        response: {
          201: identityChangeRequestResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = createIdentityChangeRequestSchema.parse(request.body);
      const result = await restaurantsService.requestIdentityChange(id, request.user.id, body);
      return reply.status(201).send(result);
    }
  );

  fastify.get(
    "/:id/identity-change-requests",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "List identity change requests submitted for a restaurant",
        tags: ["Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: z.array(identityChangeRequestResponseSchema),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = await restaurantsService.listIdentityChangeRequests(id);
      return reply.status(200).send(result);
    }
  );
};
