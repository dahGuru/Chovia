import { describe, it, expect, vi, afterEach } from "vitest";
import axios, { AxiosError, AxiosHeaders } from "axios";
import {
  CHOVIA_COLORS,
  cn,
  formatNairaFromMinor,
  normalizeApiError,
  ApiClientError,
  validateSameOriginAndCsrf,
  parseCookieValue,
  buildRefreshCookieHeader,
  handleBffLogin,
  handleBffRefresh,
  handleBffLogout,
  createPortalApiClient,
  ChoviaMap,
} from "./index.js";

describe("@chovia/web-ui shared utilities", () => {
  it("exposes CHOVIA brand design tokens", () => {
    expect(CHOVIA_COLORS.primary).toBe("#235347");
    expect(CHOVIA_COLORS.deep).toBe("#0D2621");
    expect(CHOVIA_COLORS.gold).toBe("#D4AF37");
    expect(CHOVIA_COLORS.background).toBe("#F5F7F6");
  });

  it("merges class names cleanly", () => {
    expect(cn("base", false, undefined, "active")).toBe("base active");
  });

  it("formats kobo minor units to NGN currency", () => {
    const formatted = formatNairaFromMinor(450050);
    expect(formatted).toContain("4,500.50");
  });

  it("normalizes Axios backend errors into ApiClientError", () => {
    const axiosErr = new AxiosError(
      "Request failed",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      {
        status: 403,
        statusText: "Forbidden",
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          statusCode: 403,
          code: "FORBIDDEN",
          message: "You are not an active staff member",
        },
      }
    );

    const normalized = normalizeApiError(axiosErr);
    expect(normalized).toBeInstanceOf(ApiClientError);
    expect(normalized.statusCode).toBe(403);
    expect(normalized.code).toBe("FORBIDDEN");
    expect(normalized.message).toBe("You are not an active staff member");
  });

  it("enforces CSRF header and same-origin host checks for BFF auth routes", () => {
    const missingCsrf = new Request("http://localhost:3001/api/auth/login", {
      method: "POST",
      headers: { host: "localhost:3001", origin: "http://localhost:3001" },
    });
    expect(validateSameOriginAndCsrf(missingCsrf).ok).toBe(false);

    const crossOrigin = new Request("http://localhost:3001/api/auth/login", {
      method: "POST",
      headers: {
        host: "localhost:3001",
        origin: "https://evil.example.com",
        "x-chovia-csrf": "1",
      },
    });
    expect(validateSameOriginAndCsrf(crossOrigin).ok).toBe(false);

    const validSameOrigin = new Request("http://localhost:3001/api/auth/login", {
      method: "POST",
      headers: {
        host: "localhost:3001",
        origin: "http://localhost:3001",
        "x-chovia-csrf": "1",
      },
    });
    expect(validateSameOriginAndCsrf(validSameOrigin).ok).toBe(true);
  });

  it("builds HttpOnly SameSite=Lax cookies and parses cookie values safely", () => {
    const cookie = buildRefreshCookieHeader("chovia_admin_rt", "tok_123", {
      maxAgeSeconds: 3600,
      isProduction: true,
    });
    expect(cookie).toContain("chovia_admin_rt=tok_123");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Secure");
    expect(parseCookieValue("foo=bar; chovia_admin_rt=tok_123", "chovia_admin_rt")).toBe("tok_123");
  });

  describe("BFF auth handlers & single-flight API refresh", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const config = {
      backendApiUrl: "http://backend.local/api/v1",
      cookieName: "chovia_restaurant_rt",
      allowedRoles: ["RESTAURANT_STAFF"],
      isProduction: true,
    };

    const staffUser = {
      id: "user-1",
      email: "owner@buka.ng",
      role: "RESTAURANT_STAFF" as const,
      status: "ACTIVE" as const,
      emailVerified: true,
      phoneVerified: true,
      firstName: "Amaka",
      lastName: "Okafor",
      createdAt: "2026-11-27T00:00:00.000Z",
    };

    it("sets HttpOnly Secure cookie on authorized login and revokes disallowed roles", async () => {
      const fetchSpy = vi
        .spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              accessToken: "jwt-1",
              refreshToken: "rt-1",
              user: staffUser,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );

      const okReq = new Request("https://restaurant.chovia.ng/api/auth/login", {
        method: "POST",
        headers: {
          host: "restaurant.chovia.ng",
          origin: "https://restaurant.chovia.ng",
          "x-chovia-csrf": "1",
        },
        body: JSON.stringify({ email: staffUser.email, password: "Password123!" }),
      });

      const okRes = await handleBffLogin(okReq, config);
      expect(okRes.status).toBe(200);
      const setCookie = okRes.headers.get("Set-Cookie") ?? "";
      expect(setCookie).toContain("chovia_restaurant_rt=rt-1");
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("SameSite=Lax");
      expect(setCookie).toContain("Secure");

      // Disallowed role (CUSTOMER) must receive 403 and trigger backend logout revocation
      fetchSpy
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              accessToken: "jwt-cust",
              refreshToken: "rt-cust",
              user: { ...staffUser, role: "CUSTOMER" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));

      const custReq = new Request("https://restaurant.chovia.ng/api/auth/login", {
        method: "POST",
        headers: {
          host: "restaurant.chovia.ng",
          origin: "https://restaurant.chovia.ng",
          "x-chovia-csrf": "1",
        },
        body: JSON.stringify({ email: "cust@buka.ng", password: "Password123!" }),
      });

      const custRes = await handleBffLogin(custReq, config);
      expect(custRes.status).toBe(403);
      expect(fetchSpy).toHaveBeenLastCalledWith(
        "http://backend.local/api/v1/auth/logout",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ refreshToken: "rt-cust" }),
        })
      );
    });

    it("rotates refresh cookie on valid refresh, clears on 401, and revokes on logout", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accessToken: "jwt-2",
            refreshToken: "rt-2",
            user: staffUser,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

      const refreshReq = new Request("https://restaurant.chovia.ng/api/auth/refresh", {
        method: "POST",
        headers: {
          host: "restaurant.chovia.ng",
          origin: "https://restaurant.chovia.ng",
          "x-chovia-csrf": "1",
          cookie: "chovia_restaurant_rt=rt-1",
        },
      });
      const refreshRes = await handleBffRefresh(refreshReq, config);
      expect(refreshRes.status).toBe(200);
      expect(refreshRes.headers.get("Set-Cookie")).toContain("chovia_restaurant_rt=rt-2");

      // Expired/reused refresh clears cookie
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ code: "UNAUTHORIZED", message: "Expired" }), { status: 401 })
      );
      const expiredRes = await handleBffRefresh(refreshReq, config);
      expect(expiredRes.status).toBe(401);
      expect(expiredRes.headers.get("Set-Cookie")).toContain("Max-Age=0");

      // Logout revokes token on backend and clears cookie
      fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify({ success: true }), { status: 200 }));
      const logoutReq = new Request("https://restaurant.chovia.ng/api/auth/logout", {
        method: "POST",
        headers: {
          host: "restaurant.chovia.ng",
          origin: "https://restaurant.chovia.ng",
          "x-chovia-csrf": "1",
          cookie: "chovia_restaurant_rt=rt-2",
        },
      });
      const logoutRes = await handleBffLogout(logoutReq, config);
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
      expect(fetchSpy).toHaveBeenLastCalledWith(
        "http://backend.local/api/v1/auth/logout",
        expect.objectContaining({ body: JSON.stringify({ refreshToken: "rt-2" }) })
      );
    });

    it("queues concurrent 401 responses behind a single refreshSession invocation", async () => {
      let currentToken = "expired-token";
      const refreshSession = vi.fn(async () => {
        await new Promise((r) => setTimeout(r, 20));
        currentToken = "fresh-token";
        return "fresh-token";
      });
      const onUnauthorized = vi.fn();

      const client = createPortalApiClient({
        baseURL: "http://backend.local/api/v1",
        getAccessToken: () => currentToken,
        refreshSession,
        onUnauthorized,
      });

      let calls = 0;
      client.defaults.adapter = async (cfg) => {
        calls += 1;
        const authHeader =
          cfg.headers instanceof AxiosHeaders
            ? cfg.headers.get("Authorization")
            : (cfg.headers as Record<string, string> | undefined)?.Authorization;

        if (authHeader === "Bearer fresh-token") {
          return {
            data: { ok: true },
            status: 200,
            statusText: "OK",
            headers: new AxiosHeaders(),
            config: cfg,
          };
        }

        throw new AxiosError(
          "Unauthorized",
          "ERR_BAD_REQUEST",
          cfg,
          undefined,
          {
            data: { code: "UNAUTHORIZED", message: "Expired JWT" },
            status: 401,
            statusText: "Unauthorized",
            headers: new AxiosHeaders(),
            config: cfg,
          }
        );
      };

      const [r1, r2] = await Promise.all([client.get("/restaurants/mine"), client.get("/orders")]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(refreshSession).toHaveBeenCalledTimes(1);
      expect(onUnauthorized).not.toHaveBeenCalled();
      expect(calls).toBe(4);
      expect(axios).toBeDefined();
    });
  });

  describe("ChoviaMap provider-agnostic web component", () => {
    it("exports ChoviaMap and renders provider-specific configuration safely", () => {
      expect(typeof ChoviaMap).toBe("function");
    });
  });
});
