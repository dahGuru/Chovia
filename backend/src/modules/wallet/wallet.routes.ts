import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import "../../types/auth.js";
import { authorize } from "../../plugins/auth-guard.js";
import { walletService } from "./wallet.service.js";
import {
  createWithdrawalResponseSchema,
  listWalletBanksResponseSchema,
  walletBankAccountResponseSchema,
  walletBankAccountsResponseSchema,
  walletSummaryResponseSchema,
  walletTransactionsResponseSchema,
} from "./dto/wallet.dto.js";

const idempotencyKey = z.string().trim().min(8).max(128);
const bankBody = z
  .object({
    bankCode: z.string().trim().min(1).max(32),
    accountNumber: z.string().regex(/^\d{10}$/),
  })
  .strict();
const withdrawalBody = z
  .object({ bankAccountId: z.string().uuid(), amountMinor: z.number().int().positive().safe() })
  .strict();

export const walletRoutes: FastifyPluginAsync = async (fastify) => {
  const walletRoles = ["CUSTOMER", "RIDER"] as const;
  fastify.get(
    "/banks",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        response: { 200: listWalletBanksResponseSchema },
      },
    },
    async () => ({ banks: await walletService.listBanks() }),
  );
  fastify.get(
    "/bank-accounts",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        response: { 200: walletBankAccountsResponseSchema },
      },
    },
    async (request) => ({
      accounts: await walletService.listBankAccounts(request.user.id, request.user.role),
    }),
  );
  fastify.post(
    "/bank-accounts",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        body: bankBody,
        response: { 201: walletBankAccountResponseSchema },
        headers: z.object({ "idempotency-key": idempotencyKey }),
      },
    },
    async (request, reply) => {
      const body = bankBody.parse(request.body);
      const key = idempotencyKey.parse(request.headers["idempotency-key"]);
      return reply.code(201).send(
        await walletService.addBankAccount(request.user.id, request.user.role, {
          ...body,
          idempotencyKey: key,
        }),
      );
    },
  );
  fastify.get(
    "/summary",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        response: { 200: walletSummaryResponseSchema },
      },
    },
    async (request) => walletService.summary(request.user.id, request.user.role),
  );
  fastify.get(
    "/transactions",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        querystring: z
          .object({ limit: z.coerce.number().int().min(1).max(100).default(50) })
          .strict(),
        response: { 200: walletTransactionsResponseSchema },
      },
    },
    async (request) => {
      const query = z
        .object({ limit: z.coerce.number().int().min(1).max(100).default(50) })
        .parse(request.query);
      return {
        transactions: await walletService.transactions(
          request.user.id,
          request.user.role,
          query.limit,
        ),
      };
    },
  );
  fastify.post(
    "/withdrawals",
    {
      preHandler: [fastify.authenticate, authorize([...walletRoles])],
      schema: {
        tags: ["Wallet"],
        security: [{ bearerAuth: [] }],
        body: withdrawalBody,
        response: { 200: createWithdrawalResponseSchema },
        headers: z.object({ "idempotency-key": idempotencyKey }),
      },
    },
    async (request) => {
      const body = withdrawalBody.parse(request.body);
      const key = idempotencyKey.parse(request.headers["idempotency-key"]);
      return walletService.withdraw(request.user.id, request.user.role, {
        ...body,
        idempotencyKey: key,
      });
    },
  );
};
