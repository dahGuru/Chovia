import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@chovia/web-ui";
import { adminApi } from "../services/api";
import { adminService } from "../services/adminService";
import { useAdminAuthStore } from "../store/useAuthStore";

describe("Admin Web Portal Auth Store & Services", () => {
  beforeEach(() => {
    useAdminAuthStore.getState().clearSession();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deduplicates concurrent refreshAccessToken calls and clears state on logout", async () => {
    const adminUser = {
      id: "admin-1",
      email: "admin@chovia.ng",
      role: "ADMIN" as const,
      status: "ACTIVE" as const,
      emailVerified: true,
      phoneVerified: true,
      createdAt: "2026-11-27T00:00:00.000Z",
    };

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ accessToken: "admin-jwt-1", user: adminUser }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const [t1, t2] = await Promise.all([
      useAdminAuthStore.getState().refreshAccessToken(),
      useAdminAuthStore.getState().refreshAccessToken(),
    ]);

    expect(t1).toBe("admin-jwt-1");
    expect(t2).toBe("admin-jwt-1");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true }), { status: 200 })
    );
    await useAdminAuthStore.getState().logout();
    expect(useAdminAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAdminAuthStore.getState().accessToken).toBeNull();
  });

  it("calls expected admin backend endpoints and rejects invalid image uploads before HTTP", async () => {
    const getSpy = vi.spyOn(adminApi, "get").mockResolvedValue({ data: {} });
    const postSpy = vi.spyOn(adminApi, "post").mockResolvedValue({ data: {} });
    const patchSpy = vi.spyOn(adminApi, "patch").mockResolvedValue({ data: {} });

    await adminService.getOverview();
    expect(getSpy).toHaveBeenCalledWith("/admin/overview");

    await adminService.updateRestaurantStatus("rest-1", "REJECTED", "Incomplete address");
    expect(patchSpy).toHaveBeenCalledWith("/admin/restaurants/rest-1/status", {
      status: "REJECTED",
      reason: "Incomplete address",
    });

    await adminService.approveKycApplication("kyc-1", "Docs verified");
    expect(postSpy).toHaveBeenCalledWith("/admin/riders/applications/kyc-1/approve", {
      notes: "Docs verified",
    });

    await adminService.requestRefund({ orderId: "ord-1", amountMinor: 250000, reason: "Late" });
    expect(postSpy).toHaveBeenCalledWith("/payments/refund", {
      orderId: "ord-1",
      amountMinor: 250000,
      reason: "Late",
    });

    await adminService.getPricingConfigsReadOnly();
    expect(getSpy).toHaveBeenCalledWith("/admin/pricing-configs");

    const badFile = { type: "application/pdf", size: 500 } as unknown as File;
    await expect(adminService.uploadTaxonomyImage(badFile, "categories")).rejects.toThrow(
      ApiClientError
    );
  });
});
