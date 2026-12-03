import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize } from "../../plugins/auth-guard.js";
import { bonusesService } from "./bonuses.service.js";
import {
  bonusGrantIdParamsSchema,
  bonusGrantResponseSchema,
  customerBonusSummaryResponseSchema,
  issueBonusRequestSchema,
  listBonusesQuerySchema,
  paginatedBonusesResponseSchema,
  reverseBonusRequestSchema,
} from "./dto/bonus.dto.js";

const idempotencyHeaderSchema = z.object({
  "idempotency-key": z.string().trim().min(8).max(128),
});

export const customerBonusRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["CUSTOMER"]));

  fastify.get(
    "/bonuses",
    {
      schema: {
        tags: ["Wallet", "Bonuses"],
        security: [{ bearerAuth: [] }],
        response: { 200: customerBonusSummaryResponseSchema },
      },
    },
    async (request) => bonusesService.getCustomerBonusSummary(request.user.id),
  );
};

export const adminBonusRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["ADMIN"]));

  fastify.get(
    "/",
    {
      schema: {
        tags: ["Admin", "Bonuses"],
        security: [{ bearerAuth: [] }],
        querystring: listBonusesQuerySchema,
        response: { 200: paginatedBonusesResponseSchema },
      },
    },
    async (request) => {
      const query = listBonusesQuerySchema.parse(request.query);
      return bonusesService.listBonusesForAdmin(query);
    },
  );

  fastify.post(
    "/",
    {
      schema: {
        tags: ["Admin", "Bonuses"],
        security: [{ bearerAuth: [] }],
        body: issueBonusRequestSchema,
        headers: idempotencyHeaderSchema,
        response: { 201: bonusGrantResponseSchema },
      },
    },
    async (request, reply) => {
      const body = issueBonusRequestSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return reply
        .code(201)
        .send(await bonusesService.issueBonus(request.user.id, body, headers["idempotency-key"]));
    },
  );

  fastify.post(
    "/:bonusGrantId/reverse",
    {
      schema: {
        tags: ["Admin", "Bonuses"],
        security: [{ bearerAuth: [] }],
        params: bonusGrantIdParamsSchema,
        body: reverseBonusRequestSchema,
        response: { 200: bonusGrantResponseSchema },
      },
    },
    async (request) => {
      const params = bonusGrantIdParamsSchema.parse(request.params);
      const body = reverseBonusRequestSchema.parse(request.body);
      return bonusesService.reverseBonus(request.user.id, params.bonusGrantId, body.reason);
    },
  );

  fastify.post(
    "/expire-due",
    {
      schema: {
        tags: ["Admin", "Bonuses"],
        security: [{ bearerAuth: [] }],
        response: {
          200: z.object({ expiredCount: z.number().int(), expiredMinor: z.number().int() }).strict(),
        },
      },
    },
    async () => bonusesService.expireDueBonuses(),
  );
};
