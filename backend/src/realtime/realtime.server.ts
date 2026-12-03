import type { Server as HttpServer } from "node:http";
import type { FastifyInstance } from "fastify";
import { Server as SocketServer, type Socket } from "socket.io";
import { z } from "zod";
import { createAdapter } from "@socket.io/redis-adapter";
import { env } from "../config/env.js";
import { prisma } from "../database/prisma.js";
import { redis, isRedisClientReady } from "../cache/redis.js";
import type { AuthUserPayload } from "../types/auth.js";
import {
  realtimeOutboxPayloadSchema,
  realtimeRoomSchema,
  type RealtimeEventEnvelope,
} from "./contracts.js";

const OUTBOX_CHANNEL = "chovia:realtime:outbox";
const MEMBERSHIP_RECHECK_MS = 45_000;
type SocketIdentity = AuthUserPayload & { exp?: number };

interface RealtimeSocketData {
  identity?: SocketIdentity;
  subscribedRooms?: Set<string>;
  membershipTimer?: NodeJS.Timeout;
  expiryTimer?: NodeJS.Timeout;
}

let io: SocketServer | null = null;
let adapterPublisher: ReturnType<typeof redis.duplicate> | null = null;
let adapterSubscriber: ReturnType<typeof redis.duplicate> | null = null;
let outboxSubscriber: ReturnType<typeof redis.duplicate> | null = null;

const zRoomJoin = z.object({ room: realtimeRoomSchema }).strict();

function isOperationallyActive(status: AuthUserPayload["status"]) {
  return status === "ACTIVE";
}

export async function authorizeRoom(identity: SocketIdentity, room: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: identity.id },
    select: { id: true, role: true, status: true },
  });
  if (
    !user ||
    user.role !== identity.role ||
    user.status !== identity.status ||
    !isOperationallyActive(user.status)
  ) {
    return false;
  }

  if (room === "admin:ops") return identity.role === "ADMIN";
  const parsed = realtimeRoomSchema.safeParse(room);
  if (!parsed.success) return false;
  const [kind, id] = room.split(":");
  if (!kind || !id) return false;

  if (kind === "user" || kind === "customer") {
    return id === identity.id && (kind !== "customer" || identity.role === "CUSTOMER");
  }
  if (kind === "rider") {
    if (identity.role !== "RIDER") return false;
    const rider = await prisma.riderProfile.findFirst({
      where: { id, userId: identity.id },
      select: { id: true },
    });
    return Boolean(rider);
  }
  if (kind === "restaurant") {
    if (identity.role === "ADMIN") return true;
    if (identity.role !== "RESTAURANT_STAFF") return false;
    const membership = await prisma.restaurantStaffMembership.findFirst({
      where: { restaurantId: id, userId: identity.id, status: "ACTIVE" },
      select: { id: true },
    });
    return Boolean(membership);
  }
  if (kind === "order") {
    if (identity.role === "ADMIN") return true;
    const order = await prisma.order.findUnique({
      where: { id },
      select: {
        customer: { select: { userId: true } },
        restaurant: {
          select: {
            staffMemberships: {
              where: { userId: identity.id, status: "ACTIVE" },
              select: { id: true },
              take: 1,
            },
          },
        },
        delivery: { select: { rider: { select: { userId: true } } } },
      },
    });
    return Boolean(
      order &&
      (order.customer.userId === identity.id ||
        order.restaurant.staffMemberships.length > 0 ||
        order.delivery?.rider?.userId === identity.id),
    );
  }
  return false;
}

async function joinRoom(socket: Socket, room: string) {
  const identity = (socket.data as RealtimeSocketData).identity;
  if (!identity || !(await authorizeRoom(identity, room))) return false;
  await socket.join(room);
  ((socket.data as RealtimeSocketData).subscribedRooms ??= new Set()).add(room);
  return true;
}

function tokenFromSocket(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.length > 0) return authToken;
  const authorization = socket.handshake.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length);
  }
  return null;
}

export async function initializeRealtime(
  httpServer: HttpServer,
  fastify: FastifyInstance,
): Promise<void> {
  if (io) return;
  const origins = env.CORS_ORIGIN.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const socketServer = new SocketServer(httpServer, {
    cors: { origin: origins, credentials: true },
    transports: ["websocket", "polling"],
    serveClient: false,
    maxHttpBufferSize: 100_000,
  });

  if (isRedisClientReady()) {
    adapterPublisher = redis.duplicate();
    adapterSubscriber = redis.duplicate();
    outboxSubscriber = redis.duplicate();
    const onRedisError = (label: string) => (err: Error) => {
      fastify.log.warn({ err, client: label }, "Socket.IO Redis client error");
    };
    adapterPublisher.on("error", onRedisError("adapterPublisher"));
    adapterSubscriber.on("error", onRedisError("adapterSubscriber"));
    outboxSubscriber.on("error", onRedisError("outboxSubscriber"));
    try {
      await Promise.all([
        adapterPublisher.connect(),
        adapterSubscriber.connect(),
        outboxSubscriber.connect(),
      ]);
      socketServer.adapter(
        createAdapter(adapterPublisher, adapterSubscriber, {
          key: "chovia:socket.io",
          publishOnSpecificResponseChannel: true,
        }),
      );
      await outboxSubscriber.subscribe(OUTBOX_CHANNEL);
      outboxSubscriber.on("message", (channel, message) => {
        if (channel !== OUTBOX_CHANNEL) return;
        void emitSerializedOutbox(socketServer, message, true);
      });
    } catch (error) {
      await Promise.allSettled([
        adapterPublisher.quit(),
        adapterSubscriber.quit(),
        outboxSubscriber.quit(),
      ]);
      adapterPublisher = null;
      adapterSubscriber = null;
      outboxSubscriber = null;
      if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") throw error;
      fastify.log.warn(
        { err: error },
        "Socket.IO Redis adapter unavailable; using this process only",
      );
    }
  } else if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
    throw new Error("Socket.IO requires Redis readiness in staging and production");
  }

  socketServer.use(async (socket, next) => {
    try {
      const token = tokenFromSocket(socket);
      if (!token) return next(new Error("unauthorized"));
      const identity = fastify.jwt.verify<SocketIdentity>(token);
      const user = await prisma.user.findUnique({
        where: { id: identity.id },
        select: { id: true, role: true, status: true },
      });
      if (
        !user ||
        !isOperationallyActive(user.status) ||
        user.role !== identity.role ||
        user.status !== identity.status
      ) {
        return next(new Error("unauthorized"));
      }
      (socket.data as RealtimeSocketData).identity = {
        ...identity,
        ...(typeof identity.exp === "number" ? { exp: identity.exp } : {}),
      };
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  socketServer.on("connection", (socket) => {
    const state = socket.data as RealtimeSocketData;
    state.subscribedRooms = new Set();
    if (state.identity?.role === "ADMIN") void joinRoom(socket, "admin:ops");
    void joinRoom(socket, `user:${state.identity!.id}`);
    if (state.identity?.role === "CUSTOMER") void joinRoom(socket, `customer:${state.identity.id}`);
    if (state.identity?.role === "RIDER") {
      void prisma.riderProfile
        .findUnique({ where: { userId: state.identity.id }, select: { id: true } })
        .then((rider) => rider && joinRoom(socket, `rider:${rider.id}`))
        .catch(() => socket.disconnect(true));
    }
    if (state.identity?.role === "RESTAURANT_STAFF") {
      void prisma.restaurantStaffMembership
        .findMany({
          where: { userId: state.identity.id, status: "ACTIVE" },
          select: { restaurantId: true },
        })
        .then((memberships) =>
          Promise.all(
            memberships.map(({ restaurantId }) => joinRoom(socket, `restaurant:${restaurantId}`)),
          ),
        )
        .catch(() => socket.disconnect(true));
    }

    socket.on(
      "room.join",
      (input: unknown, acknowledge?: (result: { ok: boolean; code?: string }) => void) => {
        void (async () => {
          const parsed = zRoomJoin.safeParse(input);
          if (!parsed.success) return acknowledge?.({ ok: false, code: "INVALID_ROOM" });
          const ok = await joinRoom(socket, parsed.data.room);
          acknowledge?.(ok ? { ok: true } : { ok: false, code: "FORBIDDEN" });
        })().catch(() => acknowledge?.({ ok: false, code: "FORBIDDEN" }));
      },
    );

    socket.on("room.leave", (input: unknown) => {
      const parsed = zRoomJoin.safeParse(input);
      if (!parsed.success) return;
      if (parsed.data.room === `user:${state.identity?.id}` || parsed.data.room === "admin:ops")
        return;
      void socket.leave(parsed.data.room);
      state.subscribedRooms?.delete(parsed.data.room);
    });

    state.membershipTimer = setInterval(() => {
      void (async () => {
        for (const room of state.subscribedRooms ?? []) {
          if (!(await authorizeRoom(state.identity!, room))) {
            await socket.leave(room);
            state.subscribedRooms?.delete(room);
          }
        }
      })().catch(() => socket.disconnect(true));
    }, MEMBERSHIP_RECHECK_MS);
    state.membershipTimer.unref();

    if (state.identity?.exp) {
      const delay = Math.max(0, state.identity.exp * 1000 - Date.now());
      state.expiryTimer = setTimeout(() => socket.disconnect(true), delay);
      state.expiryTimer.unref();
    }
    socket.on("disconnect", () => {
      if (state.membershipTimer) clearInterval(state.membershipTimer);
      if (state.expiryTimer) clearTimeout(state.expiryTimer);
      state.subscribedRooms?.clear();
    });
  });

  fastify.addHook("onClose", async () => {
    await new Promise<void>((resolve) => socketServer.close(() => resolve()));
    await Promise.allSettled(
      [adapterPublisher?.quit(), adapterSubscriber?.quit(), outboxSubscriber?.quit()].filter(
        Boolean,
      ),
    );
    io = null;
    adapterPublisher = null;
    adapterSubscriber = null;
    outboxSubscriber = null;
  });
  io = socketServer;
}

async function emitSerializedOutbox(
  socketServer: SocketServer,
  serialized: string,
  localOnly = false,
): Promise<void> {
  let payload: unknown;
  try {
    payload = JSON.parse(serialized);
  } catch {
    return;
  }
  const parsed = z
    .object({
      eventId: z.string().uuid(),
      occurredAt: z.string().datetime(),
      payload: realtimeOutboxPayloadSchema,
    })
    .strict()
    .safeParse(payload);
  if (!parsed.success) return;
  const envelope: RealtimeEventEnvelope = {
    eventId: parsed.data.eventId,
    version: 1,
    occurredAt: parsed.data.occurredAt,
    data: parsed.data.payload.data,
  };
  const target = localOnly ? socketServer.local : socketServer;
  target.to(parsed.data.payload.room).emit(parsed.data.payload.event, envelope);
}

export async function dispatchRealtimeOutboxEvent(event: {
  id: string;
  createdAt: Date;
  payload: unknown;
}): Promise<void> {
  const parsed = realtimeOutboxPayloadSchema.safeParse(event.payload);
  if (!parsed.success) throw new Error("Malformed REALTIME_EVENT outbox payload");
  const message = JSON.stringify({
    eventId: event.id,
    occurredAt: event.createdAt.toISOString(),
    payload: parsed.data,
  });
  if (io) {
    await emitSerializedOutbox(io, message);
    return;
  }
  if (!isRedisClientReady()) throw new Error("Redis is not ready for realtime outbox delivery");
  await redis.publish(OUTBOX_CHANNEL, message);
}
