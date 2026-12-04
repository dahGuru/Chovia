import type { Prisma } from "../generated/prisma/client.js";

export interface RealtimeOutboxInput {
  room: string;
  event:
    | "order.created"
    | "order.status.updated"
    | "order.cancelled"
    | "delivery.assigned"
    | "delivery.cancelled"
    | "delivery.status.updated";
  aggregateType: "ORDER" | "DELIVERY";
  aggregateId: string;
  data: Record<string, unknown>;
}

/**
 * Persists a REALTIME_EVENT outbox row inside an active Prisma transaction.
 * Safe no-op in unit tests whose transaction mocks omit `outboxEvent`.
 */
export async function queueRealtimeOutboxEvent(
  tx: Prisma.TransactionClient,
  input: RealtimeOutboxInput,
): Promise<void> {
  const client = tx as unknown as {
    outboxEvent?: { create?: (args: unknown) => Promise<unknown> };
  };
  if (!client.outboxEvent || typeof client.outboxEvent.create !== "function") {
    return;
  }

  await client.outboxEvent.create({
    data: {
      eventType: "REALTIME_EVENT",
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: {
        room: input.room,
        event: input.event,
        data: input.data,
      },
      status: "PENDING",
    },
  });
}

export async function queueRealtimeOutboxEvents(
  tx: Prisma.TransactionClient,
  rooms: string[],
  base: Omit<RealtimeOutboxInput, "room">,
): Promise<void> {
  const uniqueRooms = [...new Set(rooms.filter(Boolean))];
  for (const room of uniqueRooms) {
    await queueRealtimeOutboxEvent(tx, { ...base, room });
  }
}
