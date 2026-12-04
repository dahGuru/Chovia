import { describe, expect, it, vi } from "vitest";
import type { Socket } from "socket.io-client";

vi.mock("../utils/env", () => ({
  ENV: { apiBaseUrl: "http://localhost:4000/api/v1" },
}));
vi.mock("../services/tokenStorage", () => ({
  tokenStorage: { getAccessToken: vi.fn().mockResolvedValue("mock-jwt") },
}));

import { subscribeOrderRoomOnSocket } from "./useCustomerRealtime";

type Listener = (...args: unknown[]) => void;

class MockSocket {
  public connected = false;
  public emitMock = vi.fn();
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, fn: Listener) {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(fn);
    this.listeners.set(event, set);
    return this;
  }

  off(event: string, fn: Listener) {
    this.listeners.get(event)?.delete(fn);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    if (event === "room.join" || event === "room.leave") {
      this.emitMock(event, ...args);
      return true;
    }
    for (const fn of this.listeners.get(event) ?? []) {
      fn(...args);
    }
    return true;
  }

  simulateConnect() {
    this.connected = true;
    this.emit("connect");
  }

  simulateDisconnect() {
    this.connected = false;
    this.emit("disconnect");
  }
}

describe("Customer Order Room Subscription", () => {
  it("joins order room once socket initializes and connects even if mounted before socket exists", () => {
    const cleanupBefore = subscribeOrderRoomOnSocket(null, "order-1", true);
    cleanupBefore();

    const mock = new MockSocket();
    const cleanup = subscribeOrderRoomOnSocket(mock as unknown as Socket, "order-1", true);
    expect(mock.emitMock).not.toHaveBeenCalled();

    mock.simulateConnect();
    expect(mock.emitMock).toHaveBeenCalledTimes(1);
    expect(mock.emitMock).toHaveBeenCalledWith("room.join", { room: "order:order-1" });

    cleanup();
  });

  it("rejoins order room on reconnect without duplicate joins while connected", () => {
    const mock = new MockSocket();
    mock.connected = true;

    const cleanup = subscribeOrderRoomOnSocket(mock as unknown as Socket, "order-2", true);
    expect(mock.emitMock).toHaveBeenCalledTimes(1);

    mock.simulateConnect();
    expect(mock.emitMock).toHaveBeenCalledTimes(1);

    mock.simulateDisconnect();
    mock.simulateConnect();
    expect(mock.emitMock).toHaveBeenCalledTimes(2);
    expect(mock.emitMock).toHaveBeenLastCalledWith("room.join", { room: "order:order-2" });

    cleanup();
  });

  it("leaves old room and joins new room when switching orders and unmounting", () => {
    const mock = new MockSocket();
    mock.connected = true;

    const cleanupOrderA = subscribeOrderRoomOnSocket(mock as unknown as Socket, "order-A", true);
    expect(mock.emitMock).toHaveBeenCalledWith("room.join", { room: "order:order-A" });

    cleanupOrderA();
    expect(mock.emitMock).toHaveBeenCalledWith("room.leave", { room: "order:order-A" });

    const cleanupOrderB = subscribeOrderRoomOnSocket(mock as unknown as Socket, "order-B", true);
    expect(mock.emitMock).toHaveBeenCalledWith("room.join", { room: "order:order-B" });

    cleanupOrderB();
    expect(mock.emitMock).toHaveBeenCalledWith("room.leave", { room: "order:order-B" });
  });
});
