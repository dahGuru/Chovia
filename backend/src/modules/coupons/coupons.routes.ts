import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize } from "../../plugins/auth-guard.js";
import { couponsService } from "./coupons.service.js";
import {
  couponResponseSchema,
  couponRestorationResponseSchema,
  createCouponRequestSchema,
  restoreCouponRequestSchema,
} from "./dto/coupon.dto.js";

const idempotencyHeaderSchema = z.object({
  "idempotency-key": z.string().trim().min(8).max(128),
});

export const adminCouponRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["ADMIN"]));

  fastify.get(
    "/",
    {
      schema: {
        tags: ["Admin", "Coupons"],
        security: [{ bearerAuth: [] }],
        response: { 200: z.object({ items: z.array(couponResponseSchema) }).strict() },
      },
    },
    async () => ({ items: await couponsService.listCouponsForAdmin() }),
  );

  fastify.post(
    "/",
    {
      schema: {
        tags: ["Admin", "Coupons"],
        security: [{ bearerAuth: [] }],
        body: createCouponRequestSchema,
        response: { 201: couponResponseSchema },
      },
    },
    async (request, reply) => {
      const body = createCouponRequestSchema.parse(request.body);
      return reply.code(201).send(await couponsService.createCoupon(request.user.id, body));
    },
  );

  fastify.post(
    "/restore",
    {
      schema: {
        tags: ["Admin", "Coupons"],
        security: [{ bearerAuth: [] }],
        body: restoreCouponRequestSchema,
        headers: idempotencyHeaderSchema,
        response: { 200: couponRestorationResponseSchema },
      },
    },
    async (request) => {
      const body = restoreCouponRequestSchema.parse(request.body);
      const headers = idempotencyHeaderSchema.parse(request.headers);
      return couponsService.restoreForOrder({
        orderId: body.orderId,
        triggerType: body.triggerType,
        reason: body.reason,
        idempotencyKey: headers["idempotency-key"],
        actorUserId: request.user.id,
      });
    },
  );
};
