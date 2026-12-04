import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize, requireRestaurantStaff } from "../../plugins/auth-guard.js";
import { reviewsService } from "./reviews.service.js";
import {
  adminListReviewsQuerySchema,
  adminReviewResponseSchema,
  createReviewRequestSchema,
  listReviewsQuerySchema,
  moderateReviewRequestSchema,
  orderReviewsResponseSchema,
  paginatedAdminReviewsResponseSchema,
  paginatedPublicReviewsResponseSchema,
  publicReviewResponseSchema,
  reviewTargetTypeSchema,
  updateReviewRequestSchema,
} from "./dto/review.dto.js";

export const reviewsRoutes: FastifyPluginAsync = async (fastify) => {
  // Public restaurant reviews listing
  fastify.get(
    "/restaurants/:restaurantId/reviews",
    {
      schema: {
        description: "List published customer reviews and rating summary for a restaurant",
        tags: ["Reviews"],
        params: z.object({ restaurantId: z.string().uuid() }),
        querystring: listReviewsQuerySchema,
        response: {
          200: paginatedPublicReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const query = listReviewsQuerySchema.parse(request.query);
      const result = await reviewsService.listRestaurantReviews(restaurantId, query);
      return reply.status(200).send(result);
    }
  );

  // Restaurant staff / admin managed reviews listing
  fastify.get(
    "/restaurants/:restaurantId/reviews/manage",
    {
      preHandler: [fastify.authenticate, requireRestaurantStaff],
      schema: {
        description: "List restaurant reviews for staff/owner management (including flagged items)",
        tags: ["Reviews", "Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ restaurantId: z.string().uuid() }),
        querystring: listReviewsQuerySchema,
        response: {
          200: paginatedPublicReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { restaurantId } = request.params as { restaurantId: string };
      const query = listReviewsQuerySchema.parse(request.query);
      const result = await reviewsService.listRestaurantReviews(restaurantId, query, {
        includeFlagged: true,
      });
      return reply.status(200).send(result);
    }
  );

  // Authenticated rider's own reviews & summary
  fastify.get(
    "/riders/me/reviews",
    {
      preHandler: [fastify.authenticate, authorize(["RIDER", "ADMIN"])],
      schema: {
        description: "Get rating summary and published customer reviews for the authenticated rider",
        tags: ["Reviews", "Riders"],
        security: [{ bearerAuth: [] }],
        querystring: listReviewsQuerySchema,
        response: {
          200: paginatedPublicReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listReviewsQuerySchema.parse(request.query);
      const result = await reviewsService.getMyRiderReviews(request.user.id, query);
      return reply.status(200).send(result);
    }
  );

  // Public/authenticated rider reviews by rider profile ID
  fastify.get(
    "/riders/:riderId/reviews",
    {
      schema: {
        description: "List published customer reviews and rating summary for a rider",
        tags: ["Reviews", "Riders"],
        params: z.object({ riderId: z.string().uuid() }),
        querystring: listReviewsQuerySchema,
        response: {
          200: paginatedPublicReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { riderId } = request.params as { riderId: string };
      const query = listReviewsQuerySchema.parse(request.query);
      const result = await reviewsService.listRiderReviews(riderId, query);
      return reply.status(200).send(result);
    }
  );

  // Order-scoped review inspection (customer, assigned rider, restaurant staff, or admin)
  fastify.get(
    "/orders/:orderId/reviews",
    {
      preHandler: [fastify.authenticate],
      schema: {
        description: "Get restaurant and rider review state and eligibility for an order",
        tags: ["Reviews", "Orders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ orderId: z.string().uuid() }),
        response: {
          200: orderReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const result = await reviewsService.getOrderReviews(
        request.user.id,
        request.user.role,
        orderId
      );
      return reply.status(200).send(result);
    }
  );

  // Customer creates restaurant review for delivered order
  fastify.post(
    "/orders/:orderId/reviews/restaurant",
    {
      preHandler: [fastify.authenticate, authorize(["CUSTOMER"])],
      schema: {
        description: "Submit a restaurant rating and review for a delivered order",
        tags: ["Reviews", "Orders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ orderId: z.string().uuid() }),
        body: createReviewRequestSchema,
        response: {
          201: publicReviewResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = createReviewRequestSchema.parse(request.body);
      const review = await reviewsService.createRestaurantReview(
        request.user.id,
        orderId,
        body
      );
      return reply.status(201).send(review);
    }
  );

  // Customer updates restaurant review (1 edit within 24 hours)
  fastify.patch(
    "/orders/:orderId/reviews/restaurant",
    {
      preHandler: [fastify.authenticate, authorize(["CUSTOMER"])],
      schema: {
        description: "Edit a restaurant review once within 24 hours of submission",
        tags: ["Reviews", "Orders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ orderId: z.string().uuid() }),
        body: updateReviewRequestSchema,
        response: {
          200: publicReviewResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = updateReviewRequestSchema.parse(request.body);
      const review = await reviewsService.updateRestaurantReview(
        request.user.id,
        orderId,
        body
      );
      return reply.status(200).send(review);
    }
  );

  // Customer creates rider review for delivered order
  fastify.post(
    "/orders/:orderId/reviews/rider",
    {
      preHandler: [fastify.authenticate, authorize(["CUSTOMER"])],
      schema: {
        description: "Submit a rider rating and review for a delivered order",
        tags: ["Reviews", "Orders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ orderId: z.string().uuid() }),
        body: createReviewRequestSchema,
        response: {
          201: publicReviewResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = createReviewRequestSchema.parse(request.body);
      const review = await reviewsService.createRiderReview(
        request.user.id,
        orderId,
        body
      );
      return reply.status(201).send(review);
    }
  );

  // Customer updates rider review (1 edit within 24 hours)
  fastify.patch(
    "/orders/:orderId/reviews/rider",
    {
      preHandler: [fastify.authenticate, authorize(["CUSTOMER"])],
      schema: {
        description: "Edit a rider review once within 24 hours of submission",
        tags: ["Reviews", "Orders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ orderId: z.string().uuid() }),
        body: updateReviewRequestSchema,
        response: {
          200: publicReviewResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const body = updateReviewRequestSchema.parse(request.body);
      const review = await reviewsService.updateRiderReview(
        request.user.id,
        orderId,
        body
      );
      return reply.status(200).send(review);
    }
  );

  // Admin review oversight
  fastify.get(
    "/admin/reviews",
    {
      preHandler: [fastify.authenticate, authorize(["ADMIN"])],
      schema: {
        description: "List all restaurant and rider reviews for admin moderation",
        tags: ["Reviews", "Admin"],
        security: [{ bearerAuth: [] }],
        querystring: adminListReviewsQuerySchema,
        response: {
          200: paginatedAdminReviewsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = adminListReviewsQuerySchema.parse(request.query);
      const result = await reviewsService.listAdminReviews(query);
      return reply.status(200).send(result);
    }
  );

  fastify.patch(
    "/admin/reviews/:target/:reviewId/moderation",
    {
      preHandler: [fastify.authenticate, authorize(["ADMIN"])],
      schema: {
        description: "Moderate a restaurant or rider review (PUBLISHED, FLAGGED, HIDDEN)",
        tags: ["Reviews", "Admin"],
        security: [{ bearerAuth: [] }],
        params: z.object({
          target: reviewTargetTypeSchema,
          reviewId: z.string().uuid(),
        }),
        body: moderateReviewRequestSchema,
        response: {
          200: adminReviewResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { target, reviewId } = request.params as {
        target: "RESTAURANT" | "RIDER";
        reviewId: string;
      };
      const body = moderateReviewRequestSchema.parse(request.body);
      const updated = await reviewsService.moderateReview(
        request.user.id,
        target,
        reviewId,
        body,
        {
          ipAddress: request.ip,
          ...(typeof request.headers["user-agent"] === "string"
            ? { userAgent: request.headers["user-agent"] }
            : {}),
        }
      );
      return reply.status(200).send(updated);
    }
  );
};
