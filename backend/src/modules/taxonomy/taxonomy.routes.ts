import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { taxonomyService } from "./taxonomy.service.js";
import {
  cuisineResponseSchema,
  globalCategoryResponseSchema,
  listGlobalCategoriesQuerySchema,
} from "./dto/taxonomy.dto.js";

export const taxonomyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/cuisines",
    {
      schema: {
        description: "List active restaurant cuisine categories",
        tags: ["Taxonomy"],
        response: {
          200: z.array(cuisineResponseSchema),
        },
      },
    },
    async (_request, reply) => {
      const items = await taxonomyService.listActiveCuisines();
      return reply.status(200).send(items);
    }
  );

  fastify.get(
    "/taxonomy/cuisines",
    {
      schema: {
        description: "List active restaurant cuisine categories (taxonomy alias)",
        tags: ["Taxonomy"],
        response: {
          200: z.array(cuisineResponseSchema),
        },
      },
    },
    async (_request, reply) => {
      const items = await taxonomyService.listActiveCuisines();
      return reply.status(200).send(items);
    }
  );

  fastify.get(
    "/categories",
    {
      schema: {
        description: "List active global food and drink categories",
        tags: ["Taxonomy"],
        querystring: listGlobalCategoriesQuerySchema,
        response: {
          200: z.array(globalCategoryResponseSchema),
        },
      },
    },
    async (request, reply) => {
      const query = listGlobalCategoriesQuerySchema.parse(request.query);
      const items = await taxonomyService.listActiveGlobalCategories(query.kind);
      return reply.status(200).send(items);
    }
  );
};
