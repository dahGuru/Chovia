import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize } from "../../plugins/auth-guard.js";
import { settlementsService } from "./settlements.service.js";
import {
  generateWeeklySettlementsRequestSchema,
  generateWeeklySettlementsResponseSchema,
  initiateSettlementPayoutRequestSchema,
  listSettlementsQuerySchema,
  paginatedSettlementsResponseSchema,
  registerRestaurantBankAccountRequestSchema,
  restaurantBankAccountResponseSchema,
  restaurantIdParamsSchema,
  restaurantSettlementParamsSchema,
  reviewSettlementRequestSchema,
  settlementIdParamsSchema,
  settlementResponseSchema,
} from "./dto/settlement.dto.js";

const idempotencyHeaderSchema = z.object({
  "idempotency-key": z.string().trim().min(8).max(128),
});

export const adminSettlementRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["ADMIN"]));

  fastify.post(
    "/generate",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        body: generateWeeklySettlementsRequestSchema,
        headers: idempotencyHeaderSchema,
        response: { 200: generateWeeklySettlementsResponseSchema },
      },
    },
    async (request) => {
      const body = generateWeeklySettlementsRequestSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return settlementsService.generateWeeklySettlements(
        request.user.id,
        body,
        headers["idempotency-key"],
      );
    },
  );

  fastify.get(
    "/",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        querystring: listSettlementsQuerySchema,
        response: { 200: paginatedSettlementsResponseSchema },
      },
    },
    async (request) => {
      const query = listSettlementsQuerySchema.parse(request.query);
      return settlementsService.listSettlements(query);
    },
  );

  fastify.get(
    "/:settlementId",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: settlementIdParamsSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = settlementIdParamsSchema.parse(request.params);
      return settlementsService.getSettlementById(params.settlementId);
    },
  );

  fastify.post(
    "/:settlementId/approve",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: settlementIdParamsSchema,
        body: reviewSettlementRequestSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = settlementIdParamsSchema.parse(request.params);
      const body = reviewSettlementRequestSchema.parse(request.body);
      return settlementsService.approveSettlement(request.user.id, params.settlementId, body.reason);
    },
  );

  fastify.post(
    "/:settlementId/reject",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: settlementIdParamsSchema,
        body: reviewSettlementRequestSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = settlementIdParamsSchema.parse(request.params);
      const body = reviewSettlementRequestSchema.parse(request.body);
      return settlementsService.rejectSettlement(request.user.id, params.settlementId, body.reason);
    },
  );

  fastify.post(
    "/:settlementId/payout",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: settlementIdParamsSchema,
        body: initiateSettlementPayoutRequestSchema,
        headers: idempotencyHeaderSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = settlementIdParamsSchema.parse(request.params);
      const body = initiateSettlementPayoutRequestSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return settlementsService.initiateManualPayout(
        request.user.id,
        params.settlementId,
        headers["idempotency-key"],
        body,
      );
    },
  );

  fastify.post(
    "/:settlementId/reconcile",
    {
      schema: {
        tags: ["Admin", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: settlementIdParamsSchema,
        body: reviewSettlementRequestSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = settlementIdParamsSchema.parse(request.params);
      const body = reviewSettlementRequestSchema.parse(request.body);
      return settlementsService.reconcileSettlement(
        request.user.id,
        params.settlementId,
        body.reason,
      );
    },
  );
};

export const restaurantSettlementRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["RESTAURANT_STAFF", "ADMIN"]));

  fastify.get(
    "/:restaurantId/settlements",
    {
      schema: {
        tags: ["Restaurants", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: restaurantIdParamsSchema,
        querystring: listSettlementsQuerySchema.omit({ restaurantId: true }),
        response: { 200: paginatedSettlementsResponseSchema },
      },
    },
    async (request) => {
      const params = restaurantIdParamsSchema.parse(request.params);
      const query = listSettlementsQuerySchema.omit({ restaurantId: true }).parse(request.query);
      await settlementsService.verifyRestaurantStaffAccess(
        request.user.id,
        request.user.role,
        params.restaurantId,
      );
      return settlementsService.listSettlements({ ...query, restaurantId: params.restaurantId });
    },
  );

  fastify.get(
    "/:restaurantId/settlements/:settlementId",
    {
      schema: {
        tags: ["Restaurants", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: restaurantSettlementParamsSchema,
        response: { 200: settlementResponseSchema },
      },
    },
    async (request) => {
      const params = restaurantSettlementParamsSchema.parse(request.params);
      await settlementsService.verifyRestaurantStaffAccess(
        request.user.id,
        request.user.role,
        params.restaurantId,
      );
      return settlementsService.getSettlementById(params.settlementId, params.restaurantId);
    },
  );

  fastify.get(
    "/:restaurantId/bank-accounts",
    {
      schema: {
        tags: ["Restaurants", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: restaurantIdParamsSchema,
        response: { 200: z.object({ accounts: z.array(restaurantBankAccountResponseSchema) }) },
      },
    },
    async (request) => {
      const params = restaurantIdParamsSchema.parse(request.params);
      return {
        accounts: await settlementsService.listRestaurantBankAccounts(
          request.user.id,
          request.user.role,
          params.restaurantId,
        ),
      };
    },
  );

  fastify.post(
    "/:restaurantId/bank-accounts",
    {
      schema: {
        tags: ["Restaurants", "Settlements"],
        security: [{ bearerAuth: [] }],
        params: restaurantIdParamsSchema,
        body: registerRestaurantBankAccountRequestSchema,
        headers: idempotencyHeaderSchema,
        response: { 201: restaurantBankAccountResponseSchema },
      },
    },
    async (request, reply) => {
      const params = restaurantIdParamsSchema.parse(request.params);
      const body = registerRestaurantBankAccountRequestSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return reply.code(201).send(
        await settlementsService.addRestaurantBankAccount(
          request.user.id,
          request.user.role,
          params.restaurantId,
          { ...body, idempotencyKey: headers["idempotency-key"] },
        ),
      );
    },
  );
};
