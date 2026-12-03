import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize } from "../../plugins/auth-guard.js";
import { walletRefundsService } from "./wallet-refunds.service.js";
import {
  adminCreateWalletRefundSchema,
  listWalletRefundsQuerySchema,
  paginatedWalletRefundsResponseSchema,
  requestWalletRefundSchema,
  reviewWalletRefundSchema,
  walletRefundIdParamsSchema,
  walletRefundResponseSchema,
} from "./dto/wallet-refund.dto.js";

const idempotencyHeaderSchema = z.object({
  "idempotency-key": z.string().trim().min(8).max(128),
});

export const customerWalletRefundRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["CUSTOMER"]));

  fastify.get(
    "/refunds",
    {
      schema: {
        tags: ["Wallet", "Refunds"],
        security: [{ bearerAuth: [] }],
        querystring: z
          .object({
            page: z.coerce.number().int().min(1).default(1),
            limit: z.coerce.number().int().min(1).max(100).default(20),
          })
          .strict(),
        response: { 200: paginatedWalletRefundsResponseSchema },
      },
    },
    async (request) => {
      const query = z
        .object({
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        })
        .parse(request.query);
      return walletRefundsService.listForCustomer(request.user.id, query.page, query.limit);
    },
  );

  fastify.post(
    "/refunds",
    {
      schema: {
        tags: ["Wallet", "Refunds"],
        security: [{ bearerAuth: [] }],
        body: requestWalletRefundSchema,
        headers: idempotencyHeaderSchema,
        response: { 201: walletRefundResponseSchema },
      },
    },
    async (request, reply) => {
      const body = requestWalletRefundSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return reply.code(201).send(
        await walletRefundsService.requestRefund({
          actorUserId: request.user.id,
          actorRole: request.user.role,
          orderId: body.orderId,
          amountMinor: body.amountMinor,
          eligibilityType: "CUSTOMER_CHOICE",
          reason: body.reason,
          idempotencyKey: headers["idempotency-key"],
        }),
      );
    },
  );
};

export const adminWalletRefundRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["ADMIN"]));

  fastify.get(
    "/",
    {
      schema: {
        tags: ["Admin", "Wallet Refunds"],
        security: [{ bearerAuth: [] }],
        querystring: listWalletRefundsQuerySchema,
        response: { 200: paginatedWalletRefundsResponseSchema },
      },
    },
    async (request) => {
      const query = listWalletRefundsQuerySchema.parse(request.query);
      return walletRefundsService.listForAdmin(query);
    },
  );

  fastify.post(
    "/",
    {
      schema: {
        tags: ["Admin", "Wallet Refunds"],
        security: [{ bearerAuth: [] }],
        body: adminCreateWalletRefundSchema,
        headers: idempotencyHeaderSchema,
        response: { 201: walletRefundResponseSchema },
      },
    },
    async (request, reply) => {
      const body = adminCreateWalletRefundSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return reply.code(201).send(
        await walletRefundsService.requestRefund({
          actorUserId: request.user.id,
          actorRole: request.user.role,
          orderId: body.orderId,
          amountMinor: body.amountMinor,
          eligibilityType: body.eligibilityType,
          reason: body.reason,
          idempotencyKey: headers["idempotency-key"],
        }),
      );
    },
  );

  fastify.post(
    "/:walletRefundId/approve",
    {
      schema: {
        tags: ["Admin", "Wallet Refunds"],
        security: [{ bearerAuth: [] }],
        params: walletRefundIdParamsSchema,
        body: reviewWalletRefundSchema,
        response: { 200: walletRefundResponseSchema },
      },
    },
    async (request) => {
      const params = walletRefundIdParamsSchema.parse(request.params);
      const body = reviewWalletRefundSchema.parse(request.body);
      return walletRefundsService.approveRefund(
        request.user.id,
        params.walletRefundId,
        body.reason,
      );
    },
  );

  fastify.post(
    "/:walletRefundId/reject",
    {
      schema: {
        tags: ["Admin", "Wallet Refunds"],
        security: [{ bearerAuth: [] }],
        params: walletRefundIdParamsSchema,
        body: reviewWalletRefundSchema,
        response: { 200: walletRefundResponseSchema },
      },
    },
    async (request) => {
      const params = walletRefundIdParamsSchema.parse(request.params);
      const body = reviewWalletRefundSchema.parse(request.body);
      return walletRefundsService.rejectRefund(
        request.user.id,
        params.walletRefundId,
        body.reason,
      );
    },
  );
};
