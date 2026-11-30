import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@chovia/web-ui";
import { api } from "../services/api";
import { restaurantService } from "../services/restaurantService";
import { menuService } from "../services/menuService";
import { orderService } from "../services/orderService";
import { staffService } from "../services/staffService";
import { notificationService } from "../services/notificationService";
import {
  formatLocationApiError,
  isLocationRequestCancelled,
  locationService as restaurantLocationService,
} from "../services/locationService";
import { uploadService } from "../services/uploadService";
import { useAuthStore } from "../store/useAuthStore";
import { useRestaurantStore } from "../store/useRestaurantStore";

describe("Restaurant Web Portal Store & Services", () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
    useRestaurantStore.getState().clearActiveRestaurantId();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deduplicates concurrent refreshAccessToken calls and clears restaurant selection on logout", async () => {
    const mockUser = {
      id: "user-1",
      email: "owner@buka.ng",
      role: "RESTAURANT_STAFF" as const,
      status: "ACTIVE" as const,
      emailVerified: true,
      phoneVerified: true,
      createdAt: "2026-11-27T00:00:00.000Z",
    };

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ accessToken: "access-1", user: mockUser }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
      );

    const [t1, t2] = await Promise.all([
      useAuthStore.getState().refreshAccessToken(),
      useAuthStore.getState().refreshAccessToken(),
    ]);

    expect(t1).toBe("access-1");
    expect(t2).toBe("access-1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    useRestaurantStore.getState().setActiveRestaurantId("rest-123");
    expect(useRestaurantStore.getState().activeRestaurantId).toBe("rest-123");

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    await useAuthStore.getState().logout();

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(useRestaurantStore.getState().activeRestaurantId).toBeNull();
  });

  it("maps restaurant, menu, order, staff, and notification service endpoints accurately", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({ data: [] });
    const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: {} });
    const patchSpy = vi.spyOn(api, "patch").mockResolvedValue({ data: {} });
    const putSpy = vi.spyOn(api, "put").mockResolvedValue({ data: [] });
    const deleteSpy = vi.spyOn(api, "delete").mockResolvedValue({ data: { success: true } });

    await restaurantService.listMine();
    expect(getSpy).toHaveBeenCalledWith("/restaurants/mine");

    await restaurantService.updateAvailability("rest-1", "OPEN", false);
    expect(patchSpy).toHaveBeenCalledWith("/restaurants/rest-1/availability", {
      availability: "OPEN",
      manualClosure: false,
    });

    await restaurantService.upsertOperatingHours("rest-1", [
      { dayOfWeek: "MONDAY", isClosed: false, openTime: "08:00", closeTime: "21:00" },
    ]);
    expect(putSpy).toHaveBeenCalledWith("/restaurants/rest-1/operating-hours", {
      hours: [{ dayOfWeek: "MONDAY", isClosed: false, openTime: "08:00", closeTime: "21:00" }],
    });

    await menuService.toggleItemAvailability("rest-1", "item-1", "UNAVAILABLE");
    expect(patchSpy).toHaveBeenCalledWith("/restaurants/rest-1/items/item-1/availability", {
      availability: "UNAVAILABLE",
    });

    await orderService.acceptOrder("ord-1");
    expect(postSpy).toHaveBeenCalledWith("/orders/ord-1/accept", {});

    await orderService.markOrderReady("ord-1");
    expect(postSpy).toHaveBeenCalledWith("/orders/ord-1/ready", {});

    await orderService.rejectOrder("ord-1", "Out of stock");
    expect(postSpy).toHaveBeenCalledWith("/orders/ord-1/reject", { reason: "Out of stock" });

    await staffService.inviteStaff("rest-1", "Chef@Buka.ng ");
    expect(postSpy).toHaveBeenCalledWith("/staff/restaurants/rest-1/staff/invite", {
      email: "chef@buka.ng",
      role: "RESTAURANT_STAFF",
    });

    await staffService.revokeInvitation("rest-1", "inv-1");
    expect(deleteSpy).toHaveBeenCalledWith("/staff/restaurants/rest-1/invitations/inv-1");

    await notificationService.markAllAsRead();
    expect(patchSpy).toHaveBeenCalledWith("/notifications/read-all", {});
  });

  it("rejects unsupported MIME types or oversized files in uploadService before HTTP upload", async () => {
    const badMimeFile = { type: "application/pdf", size: 1024 } as unknown as File;
    await expect(
      uploadService.uploadRestaurantImage(badMimeFile, "menu", "rest-1")
    ).rejects.toThrow(ApiClientError);

    const oversizedFile = { type: "image/png", size: 6 * 1024 * 1024 } as unknown as File;
    await expect(
      uploadService.uploadRestaurantImage(oversizedFile, "menu", "rest-1")
    ).rejects.toThrow(ApiClientError);
  });

  it("maps restaurant locationService endpoints, cancellation detection, and error formatting", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValueOnce({
      data: {
        predictions: [
          {
            placeId: "geo_1",
            placeProvider: "GEOAPIFY",
            description: "Adeola Odeku Street, Lagos, Nigeria",
            mainText: "Adeola Odeku Street",
            secondaryText: "Victoria Island, Lagos",
          },
        ],
      },
    });

    const controller = new AbortController();
    const predictions = await restaurantLocationService.autocomplete(
      "Adeola",
      "sess-1",
      controller.signal
    );
    expect(predictions).toHaveLength(1);
    expect(getSpy).toHaveBeenCalledWith("/locations/autocomplete", {
      params: { input: "Adeola", sessionToken: "sess-1" },
      signal: controller.signal,
    });

    getSpy.mockResolvedValueOnce({
      data: {
        places: [],
        provider: "GEOAPIFY",
      },
    });
    const nearby = await restaurantLocationService.nearbySearch({
      latitude: 6.4281,
      longitude: 3.4219,
      radiusMeters: 2500,
      category: "restaurant",
      limit: 5,
    });
    expect(nearby.provider).toBe("GEOAPIFY");
    expect(getSpy).toHaveBeenCalledWith("/locations/nearby", {
      params: {
        lat: 6.4281,
        lon: 3.4219,
        radius: 2500,
        category: "restaurant",
        limit: 5,
      },
    });

    expect(isLocationRequestCancelled({ code: "ERR_CANCELED" })).toBe(true);
    expect(isLocationRequestCancelled(new Error("other"))).toBe(false);
    expect(
      formatLocationApiError(
        new ApiClientError(501, "MAPPING_CAPABILITY_UNSUPPORTED", "Unsupported"),
        "Fallback"
      )
    ).toContain("not supported");
    expect(
      formatLocationApiError(new ApiClientError(504, "MAPPING_PROVIDER_TIMEOUT", "Timeout"), "Fallback")
    ).toContain("timed out");
  });
});
