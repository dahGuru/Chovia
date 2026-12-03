import Fastify, { type FastifyInstance } from "fastify";
import fastifyJwt from "@fastify/jwt";
import { Redis } from "ioredis";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RealtimeEventEnvelope, RealtimeJoinResult } from "../realtime/contracts.js";

/**
 * NOTE: `socket.io-client` is not installed in `@chovia/backend` (we avoid adding test-only
 * dependencies unless needed). `MinimalSocketIoClient` speaks the real Engine.IO v4 / Socket.IO v4
 * WebSocket wire protocol (`0` OPEN, `40` CONNECT + JWT auth, `2`/`3` PING/PONG, `42`/`43`
 * EVENT/ACK, `44` CONNECT_ERROR) directly against real `socket.io` server instances.
 */

const REDIS_URL =
  process.env.REALTIME_TEST_REDIS_URL ?? process.env.REDIS_URL ?? "redis://127.0.0.1:6379";

const CUSTOMER_USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_ID_1 = "44444444-4444-4444-8444-444444444444";
const EVENT_ID_2 = "55555555-5555-4555-8555-555555555555";
const TEST_JWT_SECRET = "test-realtime-cross-instance-jwt-secret-32chars";

async function canReachRedis(url: string): Promise<boolean> {
  const probe = new Redis(url, {
    lazyConnect: true,
    connectTimeout: 1000,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  probe.on("error", () => {});
  try {
    await probe.connect();
    return (await probe.ping()) === "PONG";
  } catch {
    return false;
  } finally {
    probe.disconnect();
  }
}

const redisAvailable = await canReachRedis(REDIS_URL);

class MinimalSocketIoClient {
  private ws: WebSocket;
  private ackSeq = 1;
  private pendingAcks = new Map<number, (args: unknown[]) => void>();
  private eventWaiters: Array<{
    event: string;
    resolve: (payload: RealtimeEventEnvelope) => void;
  }> = [];
  private receivedEvents: Array<{ event: string; payload: RealtimeEventEnvelope }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
  }

  static connect(port: number, token: string): Promise<MinimalSocketIoClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
      const client = new MinimalSocketIoClient(ws);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          reject(new Error("Timed out waiting for Socket.IO handshake"));
        }
      }, 5000);

      ws.addEventListener("error", () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error("WebSocket connection error"));
        }
      });

      ws.addEventListener("message", (msg) => {
        const text = typeof msg.data === "string" ? msg.data : String(msg.data);
        if (text === "2") {
          ws.send("3");
          return;
        }
        if (text.startsWith("0")) {
          ws.send(`40${JSON.stringify({ token })}`);
          return;
        }
        if (text.startsWith("40")) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(client);
          }
          return;
        }
        if (text.startsWith("44")) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            ws.close();
            reject(new Error(`Socket.IO connect error: ${text.slice(2)}`));
          }
          return;
        }
        if (text.startsWith("43")) {
          const match = /^43(\d+)(\[.*\])$/.exec(text);
          if (match) {
            const ackId = Number(match[1]);
            const args = JSON.parse(match[2]) as unknown[];
            const resolver = client.pendingAcks.get(ackId);
            if (resolver) {
              client.pendingAcks.delete(ackId);
              resolver(args);
            }
          }
          return;
        }
        if (text.startsWith("42")) {
          const body = text.replace(/^42\d*/, "");
          const [event, payload] = JSON.parse(body) as [string, RealtimeEventEnvelope];
          const idx = client.eventWaiters.findIndex((w) => w.event === event);
          if (idx >= 0) {
            const [waiter] = client.eventWaiters.splice(idx, 1);
            waiter.resolve(payload);
          } else {
            client.receivedEvents.push({ event, payload });
          }
        }
      });
    });
  }

  joinRoom(room: string): Promise<RealtimeJoinResult> {
    const id = this.ackSeq++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingAcks.delete(id);
        reject(new Error(`Timed out waiting for room.join ack (${room})`));
      }, 4000);
      this.pendingAcks.set(id, (args) => {
        clearTimeout(timer);
        resolve((args[0] ?? { ok: false, code: "FORBIDDEN" }) as RealtimeJoinResult);
      });
      this.ws.send(`42${id}${JSON.stringify(["room.join", { room }])}`);
    });
  }

  waitForEvent(event: string, timeoutMs = 5000): Promise<RealtimeEventEnvelope> {
    const existingIdx = this.receivedEvents.findIndex((item) => item.event === event);
    if (existingIdx >= 0) {
      const [item] = this.receivedEvents.splice(existingIdx, 1);
      return Promise.resolve(item.payload);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.eventWaiters.findIndex((w) => w.resolve === resolve);
        if (idx >= 0) this.eventWaiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for Socket.IO event "${event}"`));
      }, timeoutMs);
      this.eventWaiters.push({
        event,
        resolve: (payload) => {
          clearTimeout(timer);
          resolve(payload);
        },
      });
    });
  }

  close(): void {
    if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.close();
    }
  }
}

interface ServerInstance {
  fastify: FastifyInstance;
  port: number;
  disconnectRedis: () => Promise<void>;
  dispatchRealtimeOutboxEvent: (event: {
    id: string;
    createdAt: Date;
    payload: unknown;
  }) => Promise<void>;
}

function registerPrismaMock() {
  vi.doMock("../database/prisma.js", () => ({
    prisma: {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id === CUSTOMER_USER_ID || where.id === OTHER_USER_ID) {
            return { id: where.id, role: "CUSTOMER", status: "ACTIVE" };
          }
          return null;
        }),
      },
      riderProfile: {
        findFirst: vi.fn(async () => null),
        findUnique: vi.fn(async () => null),
      },
      restaurantStaffMembership: {
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(async () => []),
      },
      order: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id !== ORDER_ID) return null;
          return {
            customer: { userId: CUSTOMER_USER_ID },
            restaurant: { staffMemberships: [] },
            delivery: null,
          };
        }),
      },
    },
  }));
}

async function startRealtimeInstance(): Promise<ServerInstance> {
  vi.resetModules();
  registerPrismaMock();

  const { initRedis, disconnectRedis } = await import("../cache/redis.js");
  const { initializeRealtime, dispatchRealtimeOutboxEvent } = await import(
    "../realtime/realtime.server.js"
  );

  await initRedis();

  const fastify = Fastify({ logger: false });
  await fastify.register(fastifyJwt, { secret: TEST_JWT_SECRET });
  await initializeRealtime(fastify.server, fastify);

  await fastify.listen({ port: 0, host: "127.0.0.1" });
  const address = fastify.server.address();
  if (!address || typeof address === "string") {
    throw new Error("Expected numeric listen port");
  }

  return {
    fastify,
    port: address.port,
    disconnectRedis,
    dispatchRealtimeOutboxEvent,
  };
}

describe.runIf(redisAvailable)("cross-instance Socket.IO delivery via Redis adapter", () => {
  let instance1: ServerInstance;
  let instance2: ServerInstance;
  let customerToken: string;
  let otherUserToken: string;
  const openClients: MinimalSocketIoClient[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.REDIS_URL = REDIS_URL;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.CORS_ORIGIN = "http://localhost:3000";

    instance1 = await startRealtimeInstance();
    instance2 = await startRealtimeInstance();

    customerToken = instance1.fastify.jwt.sign({
      id: CUSTOMER_USER_ID,
      role: "CUSTOMER",
      status: "ACTIVE",
    });
    otherUserToken = instance1.fastify.jwt.sign({
      id: OTHER_USER_ID,
      role: "CUSTOMER",
      status: "ACTIVE",
    });
  }, 20000);

  afterAll(async () => {
    for (const client of openClients) client.close();
    await Promise.allSettled([instance1?.fastify.close(), instance2?.fastify.close()]);
    await Promise.allSettled([instance1?.disconnectRedis(), instance2?.disconnectRedis()]);
    vi.resetModules();
  }, 15000);

  it("delivers room events emitted on instance 1 to a client connected to instance 2", async () => {
    const clientA = await MinimalSocketIoClient.connect(instance1.port, customerToken);
    const clientB = await MinimalSocketIoClient.connect(instance2.port, customerToken);
    openClients.push(clientA, clientB);

    const room = `order:${ORDER_ID}`;
    expect(await clientA.joinRoom(room)).toEqual({ ok: true });
    expect(await clientB.joinRoom(room)).toEqual({ ok: true });

    const eventPromiseA = clientA.waitForEvent("order.status.updated");
    const eventPromiseB = clientB.waitForEvent("order.status.updated");

    const occurredAt = new Date("2026-12-03T03:00:00.000Z");
    await instance1.dispatchRealtimeOutboxEvent({
      id: EVENT_ID_1,
      createdAt: occurredAt,
      payload: {
        room,
        event: "order.status.updated",
        data: { orderId: ORDER_ID, status: "PREPARING" },
      },
    });

    const [receivedA, receivedB] = await Promise.all([eventPromiseA, eventPromiseB]);

    expect(receivedA).toEqual({
      eventId: EVENT_ID_1,
      version: 1,
      occurredAt: occurredAt.toISOString(),
      data: { orderId: ORDER_ID, status: "PREPARING" },
    });
    expect(receivedB).toEqual(receivedA);
  });

  it("delivers worker-published outbox events across Redis to connected Socket.IO instances", async () => {
    const clientB = await MinimalSocketIoClient.connect(instance2.port, customerToken);
    openClients.push(clientB);

    const room = `order:${ORDER_ID}`;
    expect(await clientB.joinRoom(room)).toEqual({ ok: true });

    // Simulate worker process (io === null) publishing to OUTBOX_CHANNEL
    vi.resetModules();
    registerPrismaMock();
    const workerRedis = await import("../cache/redis.js");
    const workerRealtime = await import("../realtime/realtime.server.js");
    await workerRedis.initRedis();

    try {
      const eventPromiseB = clientB.waitForEvent("payment.status.updated");
      const occurredAt = new Date("2026-12-03T03:05:00.000Z");

      await workerRealtime.dispatchRealtimeOutboxEvent({
        id: EVENT_ID_2,
        createdAt: occurredAt,
        payload: {
          room,
          event: "payment.status.updated",
          data: { orderId: ORDER_ID, status: "PAID" },
        },
      });

      const receivedB = await eventPromiseB;
      expect(receivedB).toEqual({
        eventId: EVENT_ID_2,
        version: 1,
        occurredAt: occurredAt.toISOString(),
        data: { orderId: ORDER_ID, status: "PAID" },
      });
    } finally {
      await workerRedis.disconnectRedis();
    }
  });

  it("rejects invalid JWT handshakes and unauthorized room joins", async () => {
    await expect(
      MinimalSocketIoClient.connect(instance2.port, "invalid.jwt.token"),
    ).rejects.toThrow(/Socket\.IO connect error/);

    const otherClient = await MinimalSocketIoClient.connect(instance2.port, otherUserToken);
    openClients.push(otherClient);

    expect(await otherClient.joinRoom(`order:${ORDER_ID}`)).toEqual({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  it("recovers cross-instance delivery after Redis pubsub disconnect and shuts down gracefully", async () => {
    const clientA = await MinimalSocketIoClient.connect(instance1.port, customerToken);
    const clientB = await MinimalSocketIoClient.connect(instance2.port, customerToken);
    openClients.push(clientA, clientB);

    const room = `order:${ORDER_ID}`;
    expect(await clientA.joinRoom(room)).toEqual({ ok: true });
    expect(await clientB.joinRoom(room)).toEqual({ ok: true });

    // Force-disconnect all pubsub connections from the Redis server side
    const controlRedis = new Redis(REDIS_URL);
    try {
      await controlRedis.call("CLIENT", "KILL", "TYPE", "pubsub");
    } finally {
      await controlRedis.quit();
    }

    // Allow ioredis automatic reconnect & Socket.IO adapter/outbox resubscription
    await new Promise((resolve) => setTimeout(resolve, 600));

    const eventPromiseB = clientB.waitForEvent("order.status.updated", 6000);
    const occurredAt = new Date("2026-12-03T03:10:00.000Z");
    await instance1.dispatchRealtimeOutboxEvent({
      id: "66666666-6666-4666-8666-666666666666",
      createdAt: occurredAt,
      payload: {
        room,
        event: "order.status.updated",
        data: { orderId: ORDER_ID, status: "READY_FOR_PICKUP" },
      },
    });

    const receivedB = await eventPromiseB;
    expect(receivedB.data).toEqual({ orderId: ORDER_ID, status: "READY_FOR_PICKUP" });
  });
});

describe("Socket.IO Redis startup failure and graceful shutdown", () => {
  it("fails closed in staging when Redis is unavailable at startup", async () => {
    vi.resetModules();
    registerPrismaMock();
    vi.doMock("../cache/redis.js", () => ({
      isRedisClientReady: () => false,
      redis: { duplicate: vi.fn(), publish: vi.fn() },
    }));
    vi.doMock("../config/env.js", () => ({
      env: {
        NODE_ENV: "staging",
        CORS_ORIGIN: "https://staging.chovia.example",
      },
    }));

    const { initializeRealtime } = await import("../realtime/realtime.server.js");
    const fastify = Fastify({ logger: false });
    await fastify.register(fastifyJwt, { secret: TEST_JWT_SECRET });

    await expect(initializeRealtime(fastify.server, fastify)).rejects.toThrow(
      /Socket\.IO requires Redis readiness in staging and production/,
    );
    await fastify.close();
    vi.resetModules();
  });

  it("degrades gracefully in test mode without Redis and shuts down cleanly", async () => {
    vi.resetModules();
    registerPrismaMock();
    vi.doMock("../cache/redis.js", () => ({
      isRedisClientReady: () => false,
      redis: { duplicate: vi.fn(), publish: vi.fn() },
    }));
    vi.doMock("../config/env.js", () => ({
      env: {
        NODE_ENV: "test",
        CORS_ORIGIN: "http://localhost:3000",
      },
    }));

    const { initializeRealtime } = await import("../realtime/realtime.server.js");
    const fastify = Fastify({ logger: false });
    await fastify.register(fastifyJwt, { secret: TEST_JWT_SECRET });

    await expect(initializeRealtime(fastify.server, fastify)).resolves.toBeUndefined();
    await expect(fastify.close()).resolves.toBeUndefined();
    vi.resetModules();
  });
});
