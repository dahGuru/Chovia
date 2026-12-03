import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../database/prisma.js";
import { authorizeRoom } from "../realtime/realtime.server.js";
import { realtimeOutboxPayloadSchema, realtimeRoomSchema } from "../realtime/contracts.js";
import type { AuthUserPayload } from "../types/auth.js";

const activeCustomer: AuthUserPayload = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "customer@example.test",
  role: "CUSTOMER",
  status: "ACTIVE",
};

describe("Realtime room authorization and event contracts", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("accepts only known room forms and strict outbox payloads", () => {
    expect(realtimeRoomSchema.safeParse("admin:ops").success).toBe(true);
    expect(realtimeRoomSchema.safeParse(`user:${activeCustomer.id}`).success).toBe(true);
    expect(realtimeRoomSchema.safeParse("order:another-room").success).toBe(false);
    expect(
      realtimeOutboxPayloadSchema.safeParse({
        room: `customer:${activeCustomer.id}`,
        event: "order.status.updated",
        data: { orderId: activeCustomer.id, status: "CONFIRMED" },
      }).success,
    ).toBe(true);
    expect(
      realtimeOutboxPayloadSchema.safeParse({
        room: `user:${activeCustomer.id}`,
        event: "arbitrary.server.event",
        data: {},
      }).success,
    ).toBe(false);
  });

  it("allows a user to join only their own private and customer rooms", async () => {
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
      id: activeCustomer.id,
      role: "CUSTOMER",
      status: "ACTIVE",
    } as never);

    await expect(authorizeRoom(activeCustomer, `user:${activeCustomer.id}`)).resolves.toBe(true);
    await expect(authorizeRoom(activeCustomer, `customer:${activeCustomer.id}`)).resolves.toBe(
      true,
    );
    await expect(authorizeRoom(activeCustomer, "admin:ops")).resolves.toBe(false);
    await expect(
      authorizeRoom(activeCustomer, "user:22222222-2222-4222-8222-222222222222"),
    ).resolves.toBe(false);
  });

  it("checks an order subscription against the customer owner", async () => {
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
      id: activeCustomer.id,
      role: "CUSTOMER",
      status: "ACTIVE",
    } as never);
    vi.spyOn(prisma.order, "findUnique").mockResolvedValue({
      customer: { userId: activeCustomer.id },
      restaurant: { staffMemberships: [] },
      delivery: null,
    } as never);

    await expect(
      authorizeRoom(activeCustomer, "order:33333333-3333-4333-8333-333333333333"),
    ).resolves.toBe(true);
    await expect(
      authorizeRoom(
        { ...activeCustomer, id: "22222222-2222-4222-8222-222222222222" },
        "order:33333333-3333-4333-8333-333333333333",
      ),
    ).resolves.toBe(false);
  });

  it("limits the operational room to active administrators", async () => {
    const admin: AuthUserPayload = { ...activeCustomer, role: "ADMIN" };
    vi.spyOn(prisma.user, "findUnique").mockResolvedValue({
      id: admin.id,
      role: "ADMIN",
      status: "ACTIVE",
    } as never);

    await expect(authorizeRoom(admin, "admin:ops")).resolves.toBe(true);
    await expect(authorizeRoom({ ...admin, status: "SUSPENDED" }, "admin:ops")).resolves.toBe(
      false,
    );
  });
});
