import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const require = createRequire(import.meta.url);
const { Client } = require(require.resolve("pg", { paths: ["backend", "."] })) as typeof import("pg");

const API_URL = process.env.E2E_API_URL;
const DB_URL = process.env.E2E_DATABASE_URL;

async function withDb<T>(fn: (client: import("pg").Client) => Promise<T>): Promise<T> {
  if (!DB_URL) throw new Error("E2E_DATABASE_URL is required");
  const client = new Client({ connectionString: DB_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

test.describe("Financial & Authorization E2E Workflows (Live Multi-Instance API)", () => {
  test.skip(
    !API_URL || !DB_URL,
    "Set E2E_API_URL and E2E_DATABASE_URL to run live multi-instance financial API E2E tests",
  );

  test("unauthorized access attempts are rejected with 401", async ({ request }) => {
    expect((await request.get(`${API_URL}/admin/settlements`)).status()).toBe(401);
    expect((await request.get(`${API_URL}/wallet/refunds`)).status()).toBe(401);
    expect((await request.get(`${API_URL}/wallet/bonuses`)).status()).toBe(401);
  });

  test("full Customer, Rider, Restaurant & Admin financial and role-boundary E2E flow", async ({
    request,
  }) => {
    const suffix = Date.now();
    const password = "StrongPassword123!";
    const customerEmail = `e2e.cust.${suffix}@chovia.test`;
    const riderEmail = `e2e.rider.${suffix}@chovia.test`;
    const ownerEmail = `e2e.owner.${suffix}@chovia.test`;
    const adminEmail = `e2e.admin.${suffix}@chovia.test`;

    // 1. Register Customer, Rider, Restaurant Owner, and Admin candidate
    expect(
      (
        await request.post(`${API_URL}/auth/register`, {
          data: {
            firstName: "E2E",
            lastName: "Customer",
            email: customerEmail,
            phone: `+23480${String(suffix).slice(-8)}`,
            password,
          },
        })
      ).status(),
    ).toBe(201);

    expect(
      (
        await request.post(`${API_URL}/auth/rider/register`, {
          data: {
            firstName: "E2E",
            lastName: "Rider",
            email: riderEmail,
            phone: `+23481${String(suffix).slice(-8)}`,
            password,
          },
        })
      ).status(),
    ).toBe(201);

    expect(
      (
        await request.post(`${API_URL}/auth/restaurant/register`, {
          data: {
            firstName: "E2E",
            lastName: "Owner",
            email: ownerEmail,
            phone: `+23482${String(suffix).slice(-8)}`,
            password,
          },
        })
      ).status(),
    ).toBe(201);

    expect(
      (
        await request.post(`${API_URL}/auth/register`, {
          data: {
            firstName: "E2E",
            lastName: "Admin",
            email: adminEmail,
            phone: `+23483${String(suffix).slice(-8)}`,
            password,
          },
        })
      ).status(),
    ).toBe(201);

    // Verify emails (simulating OTP completion) and promote Admin in disposable DB
    const { customerId, restaurantId, menuItemId } = await withDb(async (db) => {
      await db.query(
        `UPDATE users SET "emailVerified" = true, "emailVerifiedAt" = NOW() WHERE email = ANY($1)`,
        [[customerEmail, riderEmail, ownerEmail, adminEmail]],
      );
      await db.query(`UPDATE users SET role = 'ADMIN' WHERE email = $1`, [adminEmail]);

      const custRow = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
        customerEmail,
      ]);
      const ownerRow = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [
        ownerEmail,
      ]);
      const restRes = await db.query<{ id: string }>(
        `INSERT INTO restaurants (
           id, "ownerUserId", name, phone, email, address, latitude, longitude, location, "maxDeliveryDistanceKm", status, availability, "updatedAt"
         ) VALUES (
           gen_random_uuid(), $1::uuid, $2, $3, $4, '10 Admiralty Way, Lekki', 6.4474, 3.4723,
           ST_SetSRID(ST_MakePoint(3.4723, 6.4474), 4326), 15.00, 'ACTIVE', 'OPEN', NOW()
         ) RETURNING id`,
        [ownerRow.rows[0]!.id, `E2E Bistro ${suffix}`, `+23484${String(suffix).slice(-8)}`, ownerEmail],
      );
      const rId = restRes.rows[0]!.id;
      await db.query(
        `INSERT INTO restaurant_staff_memberships (id, "restaurantId", "userId", role, status, "updatedAt")
         VALUES (gen_random_uuid(), $1::uuid, $2::uuid, 'RESTAURANT_OWNER', 'ACTIVE', NOW())`,
        [rId, ownerRow.rows[0]!.id],
      );
      const catRes = await db.query<{ id: string }>(
        `INSERT INTO menu_categories (id, "restaurantId", name, "updatedAt")
         VALUES (gen_random_uuid(), $1::uuid, 'Mains', NOW()) RETURNING id`,
        [rId],
      );
      const itemRes = await db.query<{ id: string }>(
        `INSERT INTO menu_items (id, "categoryId", name, price, availability, "updatedAt")
         VALUES (gen_random_uuid(), $1::uuid, 'Jollof Bowl', 5000.00, 'AVAILABLE', NOW()) RETURNING id`,
        [catRes.rows[0]!.id],
      );
      return { customerId: custRow.rows[0]!.id, restaurantId: rId, menuItemId: itemRes.rows[0]!.id };
    });

    // 2. Login all 4 roles
    const login = async (email: string) => {
      const res = await request.post(`${API_URL}/auth/login`, { data: { email, password } });
      expect(res.status()).toBe(200);
      return ((await res.json()) as { accessToken: string }).accessToken;
    };
    const [custToken, riderToken, ownerToken, adminToken] = await Promise.all([
      login(customerEmail),
      login(riderEmail),
      login(ownerEmail),
      login(adminEmail),
    ]);
    const custHeaders = { Authorization: `Bearer ${custToken}` };
    const riderHeaders = { Authorization: `Bearer ${riderToken}` };
    const ownerHeaders = { Authorization: `Bearer ${ownerToken}` };
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };

    // 3. Admin issues bonus, creates coupon, and updates commission config
    const bonusRes = await request.post(`${API_URL}/admin/bonuses`, {
      headers: { ...adminHeaders, "Idempotency-Key": `e2e-bonus-${suffix}` },
      data: {
        customerUserId: customerId,
        amountMinor: 50000,
        reason: "E2E Welcome Bonus",
        fundingClassification: "PLATFORM_BONUS",
        grantReference: `E2E-BG-${suffix}`,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
    });
    expect(bonusRes.status()).toBe(201);

    const couponRes = await request.post(`${API_URL}/admin/coupons`, {
      headers: adminHeaders,
      data: {
        code: `E2E${String(suffix).slice(-5)}`,
        name: "E2E Discount",
        discountType: "FIXED_MINOR",
        discountValue: 30000,
        minOrderSubtotalMinor: 0,
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      },
    });
    expect(couponRes.status()).toBe(201);

    const commRes = await request.put(`${API_URL}/admin/pricing-configs/restaurant-commission`, {
      headers: { ...adminHeaders, "Idempotency-Key": `e2e-comm-${suffix}` },
      data: { rateBps: 1500 },
    });
    expect(commRes.status()).toBe(200);

    // 4. Customer creates address, discovers restaurant, adds to cart, checks out, initializes payment, and cancels order
    const addrRes = await request.post(`${API_URL}/addresses`, {
      headers: custHeaders,
      data: {
        label: "Home",
        addressText: "15 Admiralty Way, Lekki Phase 1, Lagos",
        latitude: 6.4478,
        longitude: 3.473,
        isDefault: true,
      },
    });
    expect(addrRes.status()).toBe(201);
    const addressId = ((await addrRes.json()) as { id: string }).id;

    const menuRes = await request.get(`${API_URL}/restaurants/${restaurantId}/menu`, {
      headers: custHeaders,
    });
    expect(menuRes.status()).toBe(200);

    expect(
      (
        await request.post(`${API_URL}/cart/items`, {
          headers: custHeaders,
          data: { menuItemId, quantity: 1 },
        })
      ).status(),
    ).toBe(200);

    const checkoutRes = await request.post(`${API_URL}/orders/checkout`, {
      headers: custHeaders,
      data: {
        addressId,
        idempotencyKey: `e2e-chk-${suffix}`,
        couponCode: `E2E${String(suffix).slice(-5)}`,
        applyBonusMinor: 20000,
      },
    });
    expect(checkoutRes.status()).toBe(201);
    const order = (await checkoutRes.json()) as { id: string; status: string };
    expect(order.status).toBe("PENDING_PAYMENT");

    const payInitRes = await request.post(`${API_URL}/payments/initialize`, {
      headers: custHeaders,
      data: { orderId: order.id },
    });
    expect(payInitRes.status()).toBe(200);

    // Cancel order and check wallet/bonus/refund endpoints
    const cancelRes = await request.post(`${API_URL}/orders/${order.id}/cancel`, {
      headers: custHeaders,
      data: { reason: "E2E customer cancelled" },
    });
    expect(cancelRes.status()).toBe(200);

    const bonusSummaryRes = await request.get(`${API_URL}/wallet/bonuses`, {
      headers: custHeaders,
    });
    expect(bonusSummaryRes.status()).toBe(200);
    const bonusSummary = (await bonusSummaryRes.json()) as { nonWithdrawableBalanceMinor: number };
    expect(bonusSummary.nonWithdrawableBalanceMinor).toBeGreaterThanOrEqual(30000);

    expect((await request.get(`${API_URL}/wallet/refunds`, { headers: custHeaders })).status()).toBe(
      200,
    );

    // 5. Restaurant owner views settlement statements; Rider views wallet; Unauthorized cross-role attempts return 403
    expect(
      (
        await request.get(`${API_URL}/restaurants/${restaurantId}/settlements`, {
          headers: ownerHeaders,
        })
      ).status(),
    ).toBe(200);
    expect((await request.get(`${API_URL}/wallet/summary`, { headers: riderHeaders })).status()).toBe(
      200,
    );
    expect(
      (await request.get(`${API_URL}/admin/settlements`, { headers: custHeaders })).status(),
    ).toBe(403);
    expect(
      (await request.get(`${API_URL}/admin/settlements`, { headers: riderHeaders })).status(),
    ).toBe(403);
    expect(
      (await request.get(`${API_URL}/admin/settlements`, { headers: ownerHeaders })).status(),
    ).toBe(403);
  });
});
