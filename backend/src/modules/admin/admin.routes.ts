import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { adminService } from "./admin.service.js";
import { riderKycService } from "../delivery/rider-kyc.service.js";
import {
  adminApproveKycSchema,
  adminRejectKycSchema,
  listRiderKycApplicationsQuerySchema,
  paginatedRiderKycApplicationsSchema,
  riderKycApplicationResponseSchema,
} from "../delivery/dto/kyc.dto.js";
import {
  adminCuisineResponseSchema,
  adminGlobalCategoryResponseSchema,
  adminOverviewResponseSchema,
  adminPricingConfigsResponseSchema,
  approveIdentityChangeSchema,
  createCuisineRequestSchema,
  createGlobalCategoryRequestSchema,
  listAdminCustomersQuerySchema,
  listAdminOrdersQuerySchema,
  listAdminPaymentsQuerySchema,
  listAdminRefundsQuerySchema,
  listAdminRestaurantsQuerySchema,
  listAdminRidersQuerySchema,
  listAuditLogsQuerySchema,
  listIdentityChangeRequestsQuerySchema,
  paginatedAdminCustomersResponseSchema,
  paginatedAdminOrdersResponseSchema,
  paginatedAdminPaymentsResponseSchema,
  paginatedAdminRefundsResponseSchema,
  paginatedAdminRestaurantsResponseSchema,
  paginatedAdminRidersResponseSchema,
  paginatedAuditLogsResponseSchema,
  paginatedIdentityChangeRequestsResponseSchema,
  platformMetricsResponseSchema,
  rejectIdentityChangeSchema,
  reconcileAdminPaymentParamsSchema,
  reconcileAdminPaymentRequestSchema,
  reconcileAdminPaymentResponseSchema,
  reconcileAdminWithdrawalParamsSchema,
  reconcileAdminWithdrawalResponseSchema,
  updateCuisineRequestSchema,
  updateGlobalCategoryRequestSchema,
  updateRestaurantStatusSchema,
  updateRiderStatusByAdminSchema,
  updateUserStatusByAdminSchema,
} from "./dto/admin.dto.js";
import { identityChangeRequestResponseSchema } from "../restaurants/dto/identity-change.dto.js";
import { authorize } from "../../plugins/auth-guard.js";
import { commissionService } from "../pricing/commission.service.js";
import {
  commissionConfigParamsSchema,
  commissionConfigRequestSchema,
  commissionConfigResponseSchema,
} from "../pricing/dto/commission.dto.js";

export const adminRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.addHook("preHandler", fastify.authenticate);
  fastify.addHook("preHandler", authorize(["ADMIN"]));

  fastify.get(
    "/metrics",
    {
      schema: {
        description: "Get high-level platform health and business metrics (Admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        response: {
          200: platformMetricsResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const metrics = await adminService.getMetrics();
      return reply.status(200).send(metrics);
    },
  );

  fastify.get(
    "/overview",
    {
      schema: {
        description:
          "Get extended platform metrics, 7-day order/GMV trend, rider KYC counts, and refund totals",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        response: {
          200: adminOverviewResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const overview = await adminService.getOverview();
      return reply.status(200).send(overview);
    },
  );

  fastify.get(
    "/restaurants",
    {
      schema: {
        description: "List all restaurants across all approval statuses for administrative review",
        tags: ["Admin", "Restaurants"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminRestaurantsQuerySchema,
        response: {
          200: paginatedAdminRestaurantsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminRestaurantsQuerySchema.parse(request.query);
      const result = await adminService.listRestaurants(query);
      return reply.status(200).send(result);
    },
  );

  fastify.patch(
    "/restaurants/:id/status",
    {
      schema: {
        description: "Approve, suspend, or reject a restaurant (Admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateRestaurantStatusSchema,
        response: {
          200: z.object({ status: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateRestaurantStatusSchema.parse(request.body);
      const result = await adminService.updateRestaurantStatus(request.user.id, id, body);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/riders",
    {
      schema: {
        description: "List all riders with KYC status and availability",
        tags: ["Admin", "Riders"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminRidersQuerySchema,
        response: {
          200: paginatedAdminRidersResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminRidersQuerySchema.parse(request.query);
      const result = await adminService.listRiders(query);
      return reply.status(200).send(result);
    },
  );

  fastify.patch(
    "/riders/:id/status",
    {
      schema: {
        description: "Approve or suspend a rider profile (Admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateRiderStatusByAdminSchema,
        response: {
          200: z.object({ status: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateRiderStatusByAdminSchema.parse(request.body);
      const result = await adminService.updateRiderStatus(request.user.id, id, body);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/riders/applications",
    {
      schema: {
        description: "List rider KYC applications for admin review",
        tags: ["Admin", "Riders"],
        security: [{ bearerAuth: [] }],
        querystring: listRiderKycApplicationsQuerySchema,
        response: {
          200: paginatedRiderKycApplicationsSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listRiderKycApplicationsQuerySchema.parse(request.query);
      const result = await riderKycService.listApplications(query);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/riders/applications/:id",
    {
      schema: {
        description: "Get detailed rider KYC application with short-lived signed document URLs",
        tags: ["Admin", "Riders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        response: {
          200: riderKycApplicationResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = await riderKycService.getApplicationById(id);
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/riders/applications/:id/approve",
    {
      schema: {
        description: "Approve rider KYC application and activate rider profile",
        tags: ["Admin", "Riders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: adminApproveKycSchema.optional(),
        response: {
          200: riderKycApplicationResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body ? adminApproveKycSchema.parse(request.body) : {};
      const result = await riderKycService.approveApplication(request.user.id, id, body.notes);
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/riders/applications/:id/reject",
    {
      schema: {
        description: "Reject rider KYC application with review reason",
        tags: ["Admin", "Riders"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: adminRejectKycSchema,
        response: {
          200: riderKycApplicationResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = adminRejectKycSchema.parse(request.body);
      const result = await riderKycService.rejectApplication(
        request.user.id,
        id,
        body.reason,
        body.notes,
      );
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/customers",
    {
      schema: {
        description: "List customer profiles and account status for admin support",
        tags: ["Admin", "Users"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminCustomersQuerySchema,
        response: {
          200: paginatedAdminCustomersResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminCustomersQuerySchema.parse(request.query);
      const result = await adminService.listCustomers(query);
      return reply.status(200).send(result);
    },
  );

  fastify.patch(
    "/users/:id/status",
    {
      schema: {
        description: "Suspend, deactivate, or reactivate a user account (Admin only)",
        tags: ["Admin", "Users"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateUserStatusByAdminSchema,
        response: {
          200: z.object({ id: z.string().uuid(), status: z.string() }),
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateUserStatusByAdminSchema.parse(request.body);
      const result = await adminService.updateUserStatus(request.user.id, id, body);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/cuisines",
    {
      schema: {
        description: "List all cuisine categories including inactive ones (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        response: {
          200: z.array(adminCuisineResponseSchema),
        },
      },
    },
    async (_request, reply) => {
      const items = await adminService.listCuisines();
      return reply.status(200).send(items);
    },
  );

  fastify.post(
    "/cuisines",
    {
      schema: {
        description: "Create a cuisine category (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        body: createCuisineRequestSchema,
        response: {
          201: adminCuisineResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const body = createCuisineRequestSchema.parse(request.body);
      const created = await adminService.createCuisine(request.user.id, body);
      return reply.status(201).send(created);
    },
  );

  fastify.patch(
    "/cuisines/:id",
    {
      schema: {
        description: "Update a cuisine category (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateCuisineRequestSchema,
        response: {
          200: adminCuisineResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateCuisineRequestSchema.parse(request.body);
      const updated = await adminService.updateCuisine(request.user.id, id, body);
      return reply.status(200).send(updated);
    },
  );

  fastify.get(
    "/categories",
    {
      schema: {
        description:
          "List all global food and drink categories including inactive ones (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        querystring: z.object({ kind: z.enum(["FOOD", "DRINK"]).optional() }),
        response: {
          200: z.array(adminGlobalCategoryResponseSchema),
        },
      },
    },
    async (request, reply) => {
      const q = request.query as { kind?: "FOOD" | "DRINK" };
      const items = await adminService.listGlobalCategories(q.kind);
      return reply.status(200).send(items);
    },
  );

  fastify.post(
    "/categories",
    {
      schema: {
        description: "Create a global food or drink category (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        body: createGlobalCategoryRequestSchema,
        response: {
          201: adminGlobalCategoryResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const body = createGlobalCategoryRequestSchema.parse(request.body);
      const created = await adminService.createGlobalCategory(request.user.id, body);
      return reply.status(201).send(created);
    },
  );

  fastify.patch(
    "/categories/:id",
    {
      schema: {
        description: "Update a global food or drink category (Admin only)",
        tags: ["Admin", "Taxonomy"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: updateGlobalCategoryRequestSchema,
        response: {
          200: adminGlobalCategoryResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = updateGlobalCategoryRequestSchema.parse(request.body);
      const updated = await adminService.updateGlobalCategory(request.user.id, id, body);
      return reply.status(200).send(updated);
    },
  );

  fastify.get(
    "/orders",
    {
      schema: {
        description:
          "List orders across all restaurants with payment and status filters (Admin only)",
        tags: ["Admin", "Orders"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminOrdersQuerySchema,
        response: {
          200: paginatedAdminOrdersResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminOrdersQuerySchema.parse(request.query);
      const result = await adminService.listOrders(query);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/payments",
    {
      schema: {
        description: "List payment transactions and refundable balances (Admin only)",
        tags: ["Admin", "Payments"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminPaymentsQuerySchema,
        response: {
          200: paginatedAdminPaymentsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminPaymentsQuerySchema.parse(request.query);
      const result = await adminService.listPayments(query);
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/refunds",
    {
      schema: {
        description: "List order refund records and gateway statuses (Admin only)",
        tags: ["Admin", "Payments"],
        security: [{ bearerAuth: [] }],
        querystring: listAdminRefundsQuerySchema,
        response: {
          200: paginatedAdminRefundsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAdminRefundsQuerySchema.parse(request.query);
      const result = await adminService.listRefunds(query);
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/payments/:paymentId/reconcile",
    {
      schema: {
        description:
          "Verify provider payment attempts and record an administrator reconciliation action",
        tags: ["Admin", "Payments"],
        security: [{ bearerAuth: [] }],
        params: reconcileAdminPaymentParamsSchema,
        body: reconcileAdminPaymentRequestSchema,
        response: { 200: reconcileAdminPaymentResponseSchema },
      },
    },
    async (request, reply) => {
      const params = reconcileAdminPaymentParamsSchema.parse(request.params);
      const body = reconcileAdminPaymentRequestSchema.parse(request.body);
      const result = await adminService.reconcilePayment(
        params.paymentId,
        request.user.id,
        body.reason,
      );
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/withdrawals/:withdrawalId/reconcile",
    {
      schema: {
        description: "Verify a Paystack transfer and reconcile the withdrawal ledger status",
        tags: ["Admin", "Wallet"],
        security: [{ bearerAuth: [] }],
        params: reconcileAdminWithdrawalParamsSchema,
        body: reconcileAdminPaymentRequestSchema,
        response: { 200: reconcileAdminWithdrawalResponseSchema },
      },
    },
    async (request, reply) => {
      const params = reconcileAdminWithdrawalParamsSchema.parse(request.params);
      const body = reconcileAdminPaymentRequestSchema.parse(request.body);
      const result = await adminService.reconcileWithdrawal(
        params.withdrawalId,
        request.user.id,
        body.reason,
      );
      return reply.status(200).send(result);
    },
  );

  fastify.get(
    "/pricing-configs",
    {
      schema: {
        description:
          "Read-only view of commission and delivery pricing rules pending Phase D approval",
        tags: ["Admin", "Pricing"],
        security: [{ bearerAuth: [] }],
        response: {
          200: adminPricingConfigsResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      const configs = await adminService.getPricingConfigsReadOnly();
      return reply.status(200).send(configs);
    },
  );

  const commissionHeadersSchema = z.object({
    "idempotency-key": z.string().trim().min(8).max(128),
  });
  const saveCommissionPolicy = async (
    actorUserId: string,
    restaurantId: string | null,
    rateBps: number,
    idempotencyKey: string,
  ) =>
    commissionService.setRate({ actorUserId, restaurantId, rateBps, idempotencyKey });

  fastify.put(
    "/pricing-configs/restaurant-commission",
    {
      schema: {
        description: "Version the default restaurant commission rate (Admin only)",
        tags: ["Admin", "Pricing"],
        security: [{ bearerAuth: [] }],
        body: commissionConfigRequestSchema,
        headers: commissionHeadersSchema,
        response: { 200: commissionConfigResponseSchema },
      },
    },
    async (request, reply) => {
      const body = commissionConfigRequestSchema.parse(request.body);
      const headers = commissionHeadersSchema.parse(request.headers);
      return reply.status(200).send(
        await saveCommissionPolicy(
          request.user.id,
          null,
          body.rateBps,
          headers["idempotency-key"],
        ),
      );
    },
  );

  fastify.put(
    "/restaurants/:restaurantId/commission-config",
    {
      schema: {
        description: "Version a restaurant-specific commission agreement (Admin only)",
        tags: ["Admin", "Restaurants", "Pricing"],
        security: [{ bearerAuth: [] }],
        params: commissionConfigParamsSchema,
        body: commissionConfigRequestSchema,
        headers: commissionHeadersSchema,
        response: { 200: commissionConfigResponseSchema },
      },
    },
    async (request, reply) => {
      const params = commissionConfigParamsSchema.parse(request.params);
      const body = commissionConfigRequestSchema.parse(request.body);
      const headers = commissionHeadersSchema.parse(request.headers);
      return reply.status(200).send(
        await saveCommissionPolicy(
          request.user.id,
          params.restaurantId,
          body.rateBps,
          headers["idempotency-key"],
        ),
      );
    },
  );

  fastify.get(
    "/audit-logs",
    {
      schema: {
        description: "Query system audit logs with filters and pagination (Admin only)",
        tags: ["Admin"],
        security: [{ bearerAuth: [] }],
        querystring: listAuditLogsQuerySchema,
        response: {
          200: paginatedAuditLogsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listAuditLogsQuerySchema.parse(request.query);
      const logs = await adminService.listAuditLogs(query);
      return reply.status(200).send(logs);
    },
  );

  fastify.get(
    "/identity-change-requests",
    {
      schema: {
        description: "List restaurant/owner identity change requests for admin review",
        tags: ["Admin", "Restaurants"],
        security: [{ bearerAuth: [] }],
        querystring: listIdentityChangeRequestsQuerySchema,
        response: {
          200: paginatedIdentityChangeRequestsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = listIdentityChangeRequestsQuerySchema.parse(request.query);
      const result = await adminService.listIdentityChangeRequests(query);
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/identity-change-requests/:id/approve",
    {
      schema: {
        description:
          "Approve a pending restaurant/owner identity change request, atomically applying changes and resetting contact verification when email or phone changes",
        tags: ["Admin", "Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: approveIdentityChangeSchema,
        response: {
          200: identityChangeRequestResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = approveIdentityChangeSchema.parse(request.body ?? {});
      const result = await adminService.approveIdentityChangeRequest(request.user.id, id, body);
      return reply.status(200).send(result);
    },
  );

  fastify.post(
    "/identity-change-requests/:id/reject",
    {
      schema: {
        description: "Reject a pending restaurant/owner identity change request with reason",
        tags: ["Admin", "Restaurants"],
        security: [{ bearerAuth: [] }],
        params: z.object({ id: z.string().uuid() }),
        body: rejectIdentityChangeSchema,
        response: {
          200: identityChangeRequestResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = rejectIdentityChangeSchema.parse(request.body);
      const result = await adminService.rejectIdentityChangeRequest(request.user.id, id, body);
      return reply.status(200).send(result);
    },
  );
};
