import { describe, expect, it } from "vitest";
import { environmentSchema } from "../config/env.js";

const validStagingBase = {
  NODE_ENV: "staging" as const,
  FRONTEND_URL: "https://staging.chovia.example",
  RESTAURANT_PORTAL_URL: "https://partners.staging.chovia.example",
  DATABASE_URL: "postgresql://user:pass@ep-cool-pooler.neon.tech/chovia?sslmode=require",
  REDIS_URL: "rediss://default:pass@redis.staging.internal:6379",
  REDIS_DEPLOYMENT_TOPOLOGY: "external_tls" as const,
  JWT_ACCESS_SECRET: "staging_access_secret_at_least_32_characters_long_1",
  JWT_REFRESH_SECRET: "staging_refresh_secret_at_least_32_characters_long_2",
  OTP_HMAC_SECRET: "staging_otp_hmac_secret_at_least_32_characters_long_3",
  KYC_ENCRYPTION_KEY: "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
  CORS_ORIGIN: "https://staging.chovia.example,https://partners.staging.chovia.example",
  MOCK_INTEGRATIONS: false,
  PAYSTACK_SECRET_KEY: "sk_test_example_placeholder",
  CLOUDINARY_CLOUD_NAME: "chovia-staging",
  CLOUDINARY_API_KEY: "1234567890",
  CLOUDINARY_API_SECRET: "cloudinary-secret-placeholder",
  RESEND_API_KEY: "re_test_placeholder_1234567890",
  SENTRY_DSN: "https://examplePublicKey@o0.ingest.sentry.io/0",
  MAP_STACK: "GOOGLE" as const,
  GOOGLE_MAPS_API_KEY: "AIzaSyExamplePlaceholder",
  EXPO_ACCESS_TOKEN: "expo-token-placeholder",
};

describe("Environment Schema Validation (Workstream A5)", () => {
  it("accepts local development defaults", () => {
    const parsed = environmentSchema.safeParse({
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "dev_access_secret_32_characters_minimum_1",
      JWT_REFRESH_SECRET: "dev_refresh_secret_32_characters_minimum_2",
      OTP_HMAC_SECRET: "dev_otp_secret_32_characters_minimum_3",
    });
    expect(parsed.success).toBe(true);
  });

  it("accepts valid staging configuration with external_tls Redis", () => {
    const parsed = environmentSchema.safeParse(validStagingBase);
    expect(parsed.success).toBe(true);
  });

  it("allows internal private-network redis:// in staging only when explicitly opted in", () => {
    const parsed = environmentSchema.safeParse({
      ...validStagingBase,
      REDIS_URL: "redis://redis:6379",
      REDIS_DEPLOYMENT_TOPOLOGY: "internal_private_network",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects insecure redis:// in staging under default external_tls topology", () => {
    const parsed = environmentSchema.safeParse({
      ...validStagingBase,
      REDIS_URL: "redis://redis:6379",
      REDIS_DEPLOYMENT_TOPOLOGY: "external_tls",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects localhost REDIS_URL even when internal_private_network is set", () => {
    const parsed = environmentSchema.safeParse({
      ...validStagingBase,
      REDIS_URL: "redis://localhost:6379",
      REDIS_DEPLOYMENT_TOPOLOGY: "internal_private_network",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects localhost RESTAURANT_PORTAL_URL and FRONTEND_URL in staging and production", () => {
    const stagingLocalPortal = environmentSchema.safeParse({
      ...validStagingBase,
      RESTAURANT_PORTAL_URL: "http://localhost:3001",
    });
    expect(stagingLocalPortal.success).toBe(false);

    const prodHttpPortal = environmentSchema.safeParse({
      ...validStagingBase,
      NODE_ENV: "production",
      PAYSTACK_SECRET_KEY: "sk_live_exampleplaceholder123",
      FRONTEND_URL: "http://chovia.example",
    });
    expect(prodHttpPortal.success).toBe(false);
  });

  it("rejects missing or default KYC_ENCRYPTION_KEY in staging", () => {
    const missingKyc = environmentSchema.safeParse({
      ...validStagingBase,
      KYC_ENCRYPTION_KEY: undefined,
    });
    expect(missingKyc.success).toBe(false);

    const defaultKyc = environmentSchema.safeParse({
      ...validStagingBase,
      KYC_ENCRYPTION_KEY: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    });
    expect(defaultKyc.success).toBe(false);
  });

  it("accepts valid production configuration with live Paystack key and https portals", () => {
    const parsed = environmentSchema.safeParse({
      ...validStagingBase,
      NODE_ENV: "production",
      PAYSTACK_SECRET_KEY: "sk_live_exampleplaceholder123",
      ADMIN_PORTAL_URL: "https://admin.chovia.example",
      MARKETING_URL: "https://chovia.example",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects missing FRONTEND_URL or RESTAURANT_PORTAL_URL in production instead of falling back to localhost", () => {
    const withoutPortals: Record<string, unknown> = { ...validStagingBase };
    delete withoutPortals["FRONTEND_URL"];
    delete withoutPortals["RESTAURANT_PORTAL_URL"];
    const parsed = environmentSchema.safeParse({
      ...withoutPortals,
      NODE_ENV: "production",
      PAYSTACK_SECRET_KEY: "sk_live_exampleplaceholder123",
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects IPv4/IPv6 loopback, private/internal, and malformed portal URLs in staging and production", () => {
    const invalidUrls = [
      "http://127.0.0.1:3001",
      "https://127.0.0.2:3001",
      "https://[::1]:3001",
      "https://[::ffff:127.0.0.1]:3001",
      "https://foo.localhost",
      "https://localhost.localdomain",
      "https://10.0.0.15:3001",
      "https://192.168.1.25:3001",
      "https://172.16.0.10:3001",
      "https://169.254.169.254",
      "https://chovia-web-restaurant:3001",
      "https://portal.internal",
      "not-a-valid-url",
    ];

    for (const url of invalidUrls) {
      const stagingRes = environmentSchema.safeParse({
        ...validStagingBase,
        RESTAURANT_PORTAL_URL: url,
      });
      expect(stagingRes.success, `staging should reject ${url}`).toBe(false);

      const prodRes = environmentSchema.safeParse({
        ...validStagingBase,
        NODE_ENV: "production",
        PAYSTACK_SECRET_KEY: "sk_live_exampleplaceholder123",
        ADMIN_PORTAL_URL: url,
      });
      expect(prodRes.success, `production should reject ${url}`).toBe(false);
    }
  });

  it("accepts valid public hostnames containing misleading localhost substrings in path/query or domain label", () => {
    const parsed = environmentSchema.safeParse({
      ...validStagingBase,
      NODE_ENV: "production",
      PAYSTACK_SECRET_KEY: "sk_live_exampleplaceholder123",
      FRONTEND_URL: "https://chovia.example/?redirect=localhost",
      RESTAURANT_PORTAL_URL: "https://not-localhost.chovia.example",
      ADMIN_PORTAL_URL: "https://admin.chovia.example/localhost-info",
      MARKETING_URL: "https://www.chovia.example",
    });
    expect(parsed.success).toBe(true);
  });
});
