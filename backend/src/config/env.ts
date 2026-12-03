import "dotenv/config";
import { isIP } from "node:net";
import { z } from "zod";

const DEFAULT_DEV_JWT_ACCESS = "chovia_dev_jwt_access_secret_must_be_overridden_in_prod_32c";
const DEFAULT_DEV_JWT_REFRESH = "chovia_dev_jwt_refresh_secret_must_be_overridden_in_prod_32c";
const DEFAULT_DEV_OTP_HMAC = "chovia_dev_otp_hmac_secret_must_be_overridden_in_prod_32c";
const DEFAULT_DEV_KYC_ENCRYPTION_KEY =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const HEX_64_REGEX = /^[0-9a-fA-F]{64}$/;

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1).toLowerCase()
    : hostname.toLowerCase();
}

function ipv4FromMappedIpv6(host: string): string | null {
  const match = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
  if (match) {
    const hi = Number.parseInt(match[1]!, 16);
    const lo = Number.parseInt(match[2]!, 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(host);
  return dotted ? dotted[1]! : null;
}

function isLoopbackIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  return parts[0] === 127 || ip === "0.0.0.0";
}

function isPrivateOrNonPublicIpv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isLoopbackHostname(rawHostname: string): boolean {
  const host = stripIpv6Brackets(rawHostname);
  if (host === "localhost" || host.endsWith(".localhost") || host === "localhost.localdomain") {
    return true;
  }
  if (host === "::1" || host === "0:0:0:0:0:0:0:1" || host === "::") {
    return true;
  }
  const mappedV4 = ipv4FromMappedIpv6(host);
  if (mappedV4) return isLoopbackIpv4(mappedV4);
  if (isIP(host) === 4) return isLoopbackIpv4(host);
  return false;
}

function isDisallowedPublicPortalHostname(rawHostname: string): boolean {
  const host = stripIpv6Brackets(rawHostname);
  if (!host || isLoopbackHostname(host)) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;

  const mappedV4 = ipv4FromMappedIpv6(host);
  if (mappedV4) return isPrivateOrNonPublicIpv4(mappedV4);

  const ipVersion = isIP(host);
  if (ipVersion === 4) return isPrivateOrNonPublicIpv4(host);
  if (ipVersion === 6) {
    // Reject IPv6 ULA (fc00::/7) and link-local (fe80::/10)
    return /^(fc|fd|fe8|fe9|fea|feb)/i.test(host);
  }

  // Require at least one dot for public DNS hostnames (rejects single-label Docker service names)
  return !host.includes(".");
}

function validateServiceUrlNotLoopback(
  rawUrl: string,
  field: "DATABASE_URL" | "REDIS_URL",
  envName: "production" | "staging",
  ctx: z.RefinementCtx,
): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${envName === "production" ? "Production" : "Staging"} ${field} must be a valid URL.`,
    });
    return null;
  }
  if (isLoopbackHostname(parsed.hostname)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${envName === "production" ? "Production" : "Staging"} ${field} must not point to localhost or loopback.`,
    });
  }
  return parsed;
}

function validatePublicPortalUrl(
  rawUrl: string,
  field: "FRONTEND_URL" | "RESTAURANT_PORTAL_URL" | "ADMIN_PORTAL_URL" | "MARKETING_URL",
  envName: "production" | "staging",
  ctx: z.RefinementCtx,
): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must be a valid URL in ${envName}.`,
    });
    return;
  }

  if (parsed.username || parsed.password) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must not embed credentials in ${envName}.`,
    });
  }

  if (envName === "production" && parsed.protocol !== "https:") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must use https:// in production.`,
    });
  } else if (envName === "staging" && parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must use http:// or https:// in staging.`,
    });
  }

  if (isDisallowedPublicPortalHostname(parsed.hostname)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [field],
      message: `${field} must use a public non-loopback, non-private hostname in ${envName}.`,
    });
  }
}

function validateSelectedMapStackEnv(
  data: {
    MAP_STACK: "GOOGLE" | "GEOAPIFY_MAPLIBRE" | "OPENSTREETMAP";
    GOOGLE_MAPS_API_KEY: string;
    GEOAPIFY_API_KEY: string;
    OSM_TILE_URL: string;
    OSM_GEOCODING_URL: string;
    OSM_ROUTING_URL: string;
    OSM_PLACES_URL?: string;
  },
  envName: "production" | "staging",
  ctx: z.RefinementCtx,
): void {
  if (data.MAP_STACK === "GOOGLE") {
    if (!data.GOOGLE_MAPS_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GOOGLE_MAPS_API_KEY"],
        message: `GOOGLE_MAPS_API_KEY is required in ${envName} when MAP_STACK=GOOGLE.`,
      });
    }
    return;
  }

  if (data.MAP_STACK === "GEOAPIFY_MAPLIBRE") {
    if (!data.GEOAPIFY_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["GEOAPIFY_API_KEY"],
        message: `GEOAPIFY_API_KEY is required in ${envName} when MAP_STACK=GEOAPIFY_MAPLIBRE.`,
      });
    }
    return;
  }

  if (data.MAP_STACK === "OPENSTREETMAP") {
    if (!data.OSM_TILE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_TILE_URL"],
        message: `OSM_TILE_URL is required in ${envName} when MAP_STACK=OPENSTREETMAP.`,
      });
    } else if (data.OSM_TILE_URL.includes("tile.openstreetmap.org")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_TILE_URL"],
        message: `Public tile.openstreetmap.org cannot be used in ${envName}. Configure a self-hosted or commercial OSM tile server.`,
      });
    }

    if (!data.OSM_GEOCODING_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_GEOCODING_URL"],
        message: `OSM_GEOCODING_URL is required in ${envName} when MAP_STACK=OPENSTREETMAP.`,
      });
    } else if (data.OSM_GEOCODING_URL.includes("nominatim.openstreetmap.org")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_GEOCODING_URL"],
        message: `Public nominatim.openstreetmap.org cannot be used in ${envName}. Configure a self-hosted Nominatim/Pelias/Photon endpoint.`,
      });
    }

    if (!data.OSM_ROUTING_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_ROUTING_URL"],
        message: `OSM_ROUTING_URL is required in ${envName} when MAP_STACK=OPENSTREETMAP.`,
      });
    }

    if (data.OSM_PLACES_URL && data.OSM_PLACES_URL.includes("overpass-api.de")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["OSM_PLACES_URL"],
        message: `Public overpass-api.de cannot be used in ${envName}. Configure a self-hosted Overpass or OSM Places endpoint.`,
      });
    }
  }
}

export const environmentSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "staging", "production"]).default("development"),
    HOST: z.string().min(1).default("0.0.0.0"),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    TRUST_PROXY: z
      .string()
      .optional()
      .transform((val) => {
        if (!val || val === "false") return false;
        if (val === "true") return true;
        return val;
      }),
    FRONTEND_URL: z.string().url().default("http://localhost:3000"),
    RESTAURANT_PORTAL_URL: z.string().url().default("http://localhost:3001"),
    ADMIN_PORTAL_URL: z.string().url().optional(),
    MARKETING_URL: z.string().url().optional(),
    DATABASE_URL: z
      .string()
      .min(1)
      .default("postgresql://postgres:postgres@localhost:5432/chovia?schema=public"),
    DIRECT_URL: z.string().optional(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(10),
    WORKER_EMAIL_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(5),
    WORKER_NOTIFICATION_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(5),
    WORKER_DELIVERY_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),
    WORKER_FINANCIAL_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(1),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    REDIS_DEPLOYMENT_TOPOLOGY: z
      .enum(["external_tls", "internal_private_network"])
      .default("external_tls"),

    // JWT Security
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_REFRESH_SECRET: z.string().min(32, "JWT_REFRESH_SECRET must be at least 32 characters"),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    JWT_REFRESH_EXPIRES_IN_DAYS: z.coerce.number().int().min(1).max(90).default(30),

    // OTP Security
    OTP_HMAC_SECRET: z.string().min(32, "OTP_HMAC_SECRET must be at least 32 characters"),
    OTP_EXPIRES_IN_MINUTES: z.coerce.number().int().min(1).max(60).default(15),

    // KYC Field Encryption (AES-256-GCM, 32-byte key as 64 hex characters)
    KYC_ENCRYPTION_KEY: z
      .string()
      .regex(
        HEX_64_REGEX,
        "KYC_ENCRYPTION_KEY must be a 64-character hexadecimal string (32 bytes)",
      )
      .optional(),

    // CORS & Mocking
    CORS_ORIGIN: z
      .string()
      .default(
        "http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:8081,http://localhost:8082",
      ),
    MOCK_INTEGRATIONS: z
      .preprocess((val) => {
        if (typeof val === "boolean") return val;
        if (typeof val === "string") return val.toLowerCase() === "true";
        return false;
      }, z.boolean())
      .default(false),

    // Paystack
    PAYSTACK_SECRET_KEY: z.string().default(""),
    PAYSTACK_PUBLIC_KEY: z.string().default(""),

    // Cloudinary
    CLOUDINARY_CLOUD_NAME: z.string().default(""),
    CLOUDINARY_API_KEY: z.string().default(""),
    CLOUDINARY_API_SECRET: z.string().default(""),

    // Resend Email
    RESEND_API_KEY: z.string().default(""),
    EMAIL_FROM: z.string().default("CHOVIA <no-reply@chovia.app>"),

    // Sentry Monitoring
    SENTRY_DSN: z.string().default(""),
    SENTRY_ENVIRONMENT: z.string().default("development"),

    // Mapping Stack Configuration
    MAP_STACK: z.enum(["GOOGLE", "GEOAPIFY_MAPLIBRE", "OPENSTREETMAP"]).default("GOOGLE"),

    // Google Maps Platform
    GOOGLE_MAPS_API_KEY: z.string().default(""),
    GOOGLE_MAPS_BROWSER_API_KEY: z.string().default(""),
    GOOGLE_MAPS_USE_ROUTES_API: z
      .preprocess((val) => {
        if (typeof val === "boolean") return val;
        if (typeof val === "string") return val.toLowerCase() === "true";
        return true;
      }, z.boolean())
      .default(true),

    // Geoapify + MapLibre
    GEOAPIFY_API_KEY: z.string().default(""),
    GEOAPIFY_BROWSER_API_KEY: z.string().default(""),
    GEOAPIFY_MAP_STYLE: z.string().default("osm-bright"),

    // OpenStreetMap Self-Hosted / Configurable Stack
    OSM_TILE_URL: z.string().default(""),
    OSM_GEOCODING_URL: z.string().default(""),
    OSM_ROUTING_URL: z.string().default(""),
    OSM_PLACES_URL: z.string().default(""),
    OSM_USER_AGENT: z.string().default("CHOVIA-Backend/1.0"),

    // Expo Push Notifications
    EXPO_ACCESS_TOKEN: z.string().default(""),
  })
  .superRefine((data, ctx) => {
    const isProd = data.NODE_ENV === "production";
    const isStaging = data.NODE_ENV === "staging";

    if (isProd) {
      if (data.MOCK_INTEGRATIONS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MOCK_INTEGRATIONS"],
          message: "MOCK_INTEGRATIONS is strictly forbidden in production.",
        });
      }

      validateServiceUrlNotLoopback(data.DATABASE_URL, "DATABASE_URL", "production", ctx);
      const parsedRedis = validateServiceUrlNotLoopback(
        data.REDIS_URL,
        "REDIS_URL",
        "production",
        ctx,
      );

      if (
        parsedRedis &&
        parsedRedis.protocol !== "rediss:" &&
        !(
          data.REDIS_DEPLOYMENT_TOPOLOGY === "internal_private_network" &&
          parsedRedis.protocol === "redis:"
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["REDIS_URL"],
          message:
            "Production requires secure TLS Redis (rediss://) unless REDIS_DEPLOYMENT_TOPOLOGY=internal_private_network.",
        });
      }

      validatePublicPortalUrl(data.FRONTEND_URL, "FRONTEND_URL", "production", ctx);
      validatePublicPortalUrl(
        data.RESTAURANT_PORTAL_URL,
        "RESTAURANT_PORTAL_URL",
        "production",
        ctx,
      );
      if (data.ADMIN_PORTAL_URL) {
        validatePublicPortalUrl(data.ADMIN_PORTAL_URL, "ADMIN_PORTAL_URL", "production", ctx);
      }
      if (data.MARKETING_URL) {
        validatePublicPortalUrl(data.MARKETING_URL, "MARKETING_URL", "production", ctx);
      }

      if (!data.EXPO_ACCESS_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["EXPO_ACCESS_TOKEN"],
          message: "EXPO_ACCESS_TOKEN is required in production.",
        });
      }

      if (
        data.JWT_ACCESS_SECRET === DEFAULT_DEV_JWT_ACCESS ||
        data.JWT_ACCESS_SECRET.includes("dev")
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_ACCESS_SECRET"],
          message: "Insecure or default JWT_ACCESS_SECRET cannot be used in production.",
        });
      }

      if (
        data.JWT_REFRESH_SECRET === DEFAULT_DEV_JWT_REFRESH ||
        data.JWT_REFRESH_SECRET.includes("dev")
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "Insecure or default JWT_REFRESH_SECRET cannot be used in production.",
        });
      }

      if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct keys.",
        });
      }

      if (data.OTP_HMAC_SECRET === DEFAULT_DEV_OTP_HMAC || data.OTP_HMAC_SECRET.includes("dev")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["OTP_HMAC_SECRET"],
          message: "Insecure or default OTP_HMAC_SECRET cannot be used in production.",
        });
      }

      if (!data.KYC_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["KYC_ENCRYPTION_KEY"],
          message: "KYC_ENCRYPTION_KEY is required in production.",
        });
      } else if (data.KYC_ENCRYPTION_KEY.toLowerCase() === DEFAULT_DEV_KYC_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["KYC_ENCRYPTION_KEY"],
          message: "Default development KYC_ENCRYPTION_KEY cannot be used in production.",
        });
      }

      if (data.CORS_ORIGIN === "*" || data.CORS_ORIGIN.includes("*")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CORS_ORIGIN"],
          message: "Wildcard CORS origin is forbidden in production with credentials.",
        });
      }

      // Paystack Live Key validation: Production must use a live key and reject any test or mock key
      if (!data.PAYSTACK_SECRET_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["PAYSTACK_SECRET_KEY"],
          message: "PAYSTACK_SECRET_KEY is required in production.",
        });
      } else if (!/^sk_live_[a-zA-Z0-9]+$/.test(data.PAYSTACK_SECRET_KEY)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["PAYSTACK_SECRET_KEY"],
          message:
            "Production requires a valid Paystack live secret key (sk_live_...). Test or mock keys are rejected.",
        });
      }

      if (!data.CLOUDINARY_CLOUD_NAME || !data.CLOUDINARY_API_KEY || !data.CLOUDINARY_API_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CLOUDINARY_CLOUD_NAME"],
          message:
            "Cloudinary credentials (CLOUD_NAME, API_KEY, API_SECRET) are required in production.",
        });
      }

      if (!data.RESEND_API_KEY || !data.RESEND_API_KEY.startsWith("re_")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RESEND_API_KEY"],
          message: "A valid RESEND_API_KEY starting with 're_' is required in production.",
        });
      }

      validateSelectedMapStackEnv(data, "production", ctx);

      if (!data.SENTRY_DSN || !data.SENTRY_DSN.startsWith("http")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["SENTRY_DSN"],
          message: "A valid SENTRY_DSN URL is mandatory in production.",
        });
      }
    } else if (isStaging) {
      if (data.MOCK_INTEGRATIONS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MOCK_INTEGRATIONS"],
          message: "MOCK_INTEGRATIONS is strictly forbidden in staging.",
        });
      }

      validateServiceUrlNotLoopback(data.DATABASE_URL, "DATABASE_URL", "staging", ctx);
      const parsedRedis = validateServiceUrlNotLoopback(
        data.REDIS_URL,
        "REDIS_URL",
        "staging",
        ctx,
      );

      if (
        parsedRedis &&
        parsedRedis.protocol !== "rediss:" &&
        !(
          data.REDIS_DEPLOYMENT_TOPOLOGY === "internal_private_network" &&
          parsedRedis.protocol === "redis:"
        )
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["REDIS_URL"],
          message:
            "Staging requires secure TLS Redis (rediss://) unless REDIS_DEPLOYMENT_TOPOLOGY=internal_private_network.",
        });
      }

      validatePublicPortalUrl(data.FRONTEND_URL, "FRONTEND_URL", "staging", ctx);
      validatePublicPortalUrl(data.RESTAURANT_PORTAL_URL, "RESTAURANT_PORTAL_URL", "staging", ctx);
      if (data.ADMIN_PORTAL_URL) {
        validatePublicPortalUrl(data.ADMIN_PORTAL_URL, "ADMIN_PORTAL_URL", "staging", ctx);
      }
      if (data.MARKETING_URL) {
        validatePublicPortalUrl(data.MARKETING_URL, "MARKETING_URL", "staging", ctx);
      }

      if (!data.EXPO_ACCESS_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["EXPO_ACCESS_TOKEN"],
          message: "EXPO_ACCESS_TOKEN is required in staging.",
        });
      }

      if (
        data.JWT_ACCESS_SECRET === DEFAULT_DEV_JWT_ACCESS ||
        data.JWT_ACCESS_SECRET.includes("dev")
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_ACCESS_SECRET"],
          message: "Insecure or default JWT_ACCESS_SECRET cannot be used in staging.",
        });
      }

      if (
        data.JWT_REFRESH_SECRET === DEFAULT_DEV_JWT_REFRESH ||
        data.JWT_REFRESH_SECRET.includes("dev")
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "Insecure or default JWT_REFRESH_SECRET cannot be used in staging.",
        });
      }

      if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["JWT_REFRESH_SECRET"],
          message: "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct keys in staging.",
        });
      }

      if (!data.PAYSTACK_SECRET_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["PAYSTACK_SECRET_KEY"],
          message: "PAYSTACK_SECRET_KEY is required in staging.",
        });
      }

      if (!data.CLOUDINARY_CLOUD_NAME || !data.CLOUDINARY_API_KEY || !data.CLOUDINARY_API_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CLOUDINARY_CLOUD_NAME"],
          message:
            "Cloudinary credentials (CLOUD_NAME, API_KEY, API_SECRET) are required in staging.",
        });
      }

      if (!data.RESEND_API_KEY || !data.RESEND_API_KEY.startsWith("re_")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["RESEND_API_KEY"],
          message: "A valid RESEND_API_KEY starting with 're_' is required in staging.",
        });
      }

      validateSelectedMapStackEnv(data, "staging", ctx);

      if (!data.SENTRY_DSN || !data.SENTRY_DSN.startsWith("http")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["SENTRY_DSN"],
          message: "A valid SENTRY_DSN URL is mandatory in staging.",
        });
      }

      if (!data.KYC_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["KYC_ENCRYPTION_KEY"],
          message: "KYC_ENCRYPTION_KEY is required in staging.",
        });
      } else if (data.KYC_ENCRYPTION_KEY.toLowerCase() === DEFAULT_DEV_KYC_ENCRYPTION_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["KYC_ENCRYPTION_KEY"],
          message: "Default development KYC_ENCRYPTION_KEY cannot be used in staging.",
        });
      }
    } else {
      // In development or test, if secrets are not explicitly provided, supply safe development defaults
      if (!data.JWT_ACCESS_SECRET) {
        data.JWT_ACCESS_SECRET = DEFAULT_DEV_JWT_ACCESS;
      }
      if (!data.JWT_REFRESH_SECRET) {
        data.JWT_REFRESH_SECRET = DEFAULT_DEV_JWT_REFRESH;
      }
      if (!data.OTP_HMAC_SECRET) {
        data.OTP_HMAC_SECRET = DEFAULT_DEV_OTP_HMAC;
      }
      if (!data.KYC_ENCRYPTION_KEY) {
        data.KYC_ENCRYPTION_KEY = DEFAULT_DEV_KYC_ENCRYPTION_KEY;
      }
    }
  });

export type Environment = z.infer<typeof environmentSchema>;

// Provide dev fallbacks in process.env before parsing if dev/test
if (process.env["NODE_ENV"] !== "production" && process.env["NODE_ENV"] !== "staging") {
  if (!process.env["JWT_ACCESS_SECRET"]) {
    process.env["JWT_ACCESS_SECRET"] = DEFAULT_DEV_JWT_ACCESS;
  }
  if (!process.env["JWT_REFRESH_SECRET"]) {
    process.env["JWT_REFRESH_SECRET"] = DEFAULT_DEV_JWT_REFRESH;
  }
  if (!process.env["OTP_HMAC_SECRET"]) {
    process.env["OTP_HMAC_SECRET"] = DEFAULT_DEV_OTP_HMAC;
  }
  if (!process.env["KYC_ENCRYPTION_KEY"]) {
    process.env["KYC_ENCRYPTION_KEY"] = DEFAULT_DEV_KYC_ENCRYPTION_KEY;
  }
}

export const env = environmentSchema.parse(process.env);
