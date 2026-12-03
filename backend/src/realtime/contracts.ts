import { z } from "zod";

export const realtimeEventNameSchema = z.enum([
  "order.status.updated",
  "payment.status.updated",
  "wallet.balance.updated",
  "refund.status.updated",
  "withdrawal.status.updated",
  "delivery.assigned",
  "delivery.cancelled",
  "delivery.status.updated",
  "wallet.earnings.updated",
  "order.created",
  "order.cancelled",
  "menu.stock.updated",
  "settlement.status.updated",
  "payment.reconciliation.required",
  "withdrawal.failed",
  "delivery.dispute.created",
  "operational.alert.created",
  "restaurant.identity.change.requested",
]);

export const realtimeRoomSchema = z.union([
  z.literal("admin:ops"),
  z.string().regex(/^(user|customer|rider|restaurant|order):[0-9a-f-]{36}$/i),
]);

export const realtimeOutboxPayloadSchema = z
  .object({
    room: realtimeRoomSchema,
    event: realtimeEventNameSchema,
    data: z.record(z.string(), z.unknown()),
  })
  .strict();

export interface RealtimeEventEnvelope {
  eventId: string;
  version: 1;
  occurredAt: string;
  data: Record<string, unknown>;
}

export interface RealtimeJoinResult {
  ok: boolean;
  code?: "INVALID_ROOM" | "FORBIDDEN";
}
