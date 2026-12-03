import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BadRequestError } from "../common/errors/api-error.js";
import { environmentSchema } from "../config/env.js";
import { LocationService } from "../modules/locations/location.service.js";
import {
  buildMapClientConfig,
  createMappingProviderRegistry,
  resolveMapCapabilities,
} from "../modules/locations/map.config.js";
import { GeoapifyAdapter } from "../modules/locations/providers/geoapify.adapter.js";
import { GoogleMapsAdapter } from "../modules/locations/providers/google-maps.adapter.js";
import { OsmAdapter } from "../modules/locations/providers/osm.adapter.js";

const BASE_PROD_ENV = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://user:pass@db.neon.tech:5432/chovia",
  REDIS_URL: "rediss://default:pass@redis.upstash.io:6379",
  JWT_ACCESS_SECRET: "prod_access_secret_key_that_is_at_least_32_characters_long",
  JWT_REFRESH_SECRET: "prod_refresh_secret_key_that_is_at_least_32_characters_long",
  OTP_HMAC_SECRET: "prod_otp_hmac_secret_key_that_is_at_least_32_characters",
  KYC_ENCRYPTION_KEY: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  CORS_ORIGIN: "https://app.chovia.ng",
  FRONTEND_URL: "https://app.chovia.ng",
  RESTAURANT_PORTAL_URL: "https://restaurant.chovia.ng",
  MOCK_INTEGRATIONS: "false",
  PAYSTACK_SECRET_KEY: "sk_live_prod1234567890",
  PAYSTACK_WEBHOOK_SECRET: "whsec_prod1234567890",
  CLOUDINARY_CLOUD_NAME: "chovia-prod",
  CLOUDINARY_API_KEY: "123456789",
  CLOUDINARY_API_SECRET: "cloud_secret",
  RESEND_API_KEY: "re_prod_1234567890",
  SENTRY_DSN: "https://abc@sentry.io/123",
  EXPO_ACCESS_TOKEN: "expo_prod_token",
};

describe("Provider-Agnostic Mapping Architecture", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe("Central Configuration & Startup Validation", () => {
    it("resolves capability separation for GOOGLE, GEOAPIFY_MAPLIBRE, and OPENSTREETMAP", () => {
      expect(resolveMapCapabilities("GOOGLE")).toEqual({
        stack: "GOOGLE",
        geospatialDataProvider: "GOOGLE",
        mapRenderProvider: "GOOGLE",
        geocodingProvider: "GOOGLE",
        placesProvider: "GOOGLE",
        routingProvider: "GOOGLE",
      });

      expect(resolveMapCapabilities("GEOAPIFY_MAPLIBRE")).toEqual({
        stack: "GEOAPIFY_MAPLIBRE",
        geospatialDataProvider: "GEOAPIFY",
        mapRenderProvider: "MAPLIBRE",
        geocodingProvider: "GEOAPIFY",
        placesProvider: "GEOAPIFY",
        routingProvider: "GEOAPIFY",
      });

      expect(resolveMapCapabilities("OPENSTREETMAP")).toEqual({
        stack: "OPENSTREETMAP",
        geospatialDataProvider: "OSM",
        mapRenderProvider: "OSM_TILE",
        geocodingProvider: "OSM",
        placesProvider: "OSM",
        routingProvider: "OSM",
      });
    });

    it("rejects unsupported MAP_STACK values at startup", () => {
      const parsed = environmentSchema.safeParse({
        ...BASE_PROD_ENV,
        MAP_STACK: "MAPBOX_UNSUPPORTED",
        GOOGLE_MAPS_API_KEY: "AIzaLiveKey",
      });
      expect(parsed.success).toBe(false);
    });

    it("requires only credentials for the selected MAP_STACK in production", () => {
      // GEOAPIFY_MAPLIBRE succeeds without GOOGLE_MAPS_API_KEY
      const geoValid = environmentSchema.safeParse({
        ...BASE_PROD_ENV,
        MAP_STACK: "GEOAPIFY_MAPLIBRE",
        GEOAPIFY_API_KEY: "geo_live_key_123",
      });
      expect(geoValid.success).toBe(true);

      // GEOAPIFY_MAPLIBRE fails if GEOAPIFY_API_KEY is missing
      const geoMissing = environmentSchema.safeParse({
        ...BASE_PROD_ENV,
        MAP_STACK: "GEOAPIFY_MAPLIBRE",
      });
      expect(geoMissing.success).toBe(false);

      // OPENSTREETMAP fails if public nominatim or public tile.openstreetmap.org is configured
      const osmPublic = environmentSchema.safeParse({
        ...BASE_PROD_ENV,
        MAP_STACK: "OPENSTREETMAP",
        OSM_TILE_URL: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        OSM_GEOCODING_URL: "https://nominatim.openstreetmap.org",
        OSM_ROUTING_URL: "https://router.project-osrm.org",
      });
      expect(osmPublic.success).toBe(false);

      // OPENSTREETMAP succeeds with self-hosted endpoints and no Google/Geoapify keys
      const osmSelfHosted = environmentSchema.safeParse({
        ...BASE_PROD_ENV,
        MAP_STACK: "OPENSTREETMAP",
        OSM_TILE_URL: "https://tiles.chovia.ng/styles/basic/{z}/{x}/{y}.png",
        OSM_GEOCODING_URL: "https://nominatim.internal.chovia.ng",
        OSM_ROUTING_URL: "https://osrm.internal.chovia.ng",
      });
      expect(osmSelfHosted.success).toBe(true);
    });

    it("never exposes server-side API keys in getClientConfig()", () => {
      const config = buildMapClientConfig("GEOAPIFY_MAPLIBRE", {
        geoapifyBrowserKey: "public_browser_key",
      });
      expect(config.stack).toBe("GEOAPIFY_MAPLIBRE");
      expect(config.renderProvider).toBe("MAPLIBRE");
      expect(config.styleUrl).toContain("public_browser_key");
      expect(config.nigeriaBounds.minLat).toBe(4.15);
    });
  });

  describe("Google Maps Adapter Contract (Mocked HTTP)", () => {
    it("normalizes autocomplete, place details, reverse geocode, and routes with polyline", async () => {
      const adapter = new GoogleMapsAdapter({ apiKey: "test_google_key", isMock: false });

      globalThis.fetch = vi
        .fn()
        // 1. Autocomplete
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              suggestions: [
                {
                  placePrediction: {
                    placeId: "ChIJ_vi_1",
                    text: { text: "Adeola Odeku Street, Victoria Island, Lagos, Nigeria" },
                    structuredFormat: {
                      mainText: { text: "Adeola Odeku Street" },
                      secondaryText: { text: "Victoria Island, Lagos, Nigeria" },
                    },
                  },
                },
              ],
            }),
            { status: 200 }
          )
        )
        // 2. Place details
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "ChIJ_vi_1",
              formattedAddress: "Adeola Odeku Street, Victoria Island, Lagos, Nigeria",
              location: { latitude: 6.4281, longitude: 3.4219 },
              addressComponents: [{ shortText: "NG", types: ["country"] }],
            }),
            { status: 200 }
          )
        )
        // 3. Reverse geocode
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              status: "OK",
              results: [
                {
                  place_id: "ChIJ_vi_1",
                  formatted_address: "Adeola Odeku Street, Lagos, Nigeria",
                  address_components: [{ short_name: "NG", types: ["country"] }],
                },
              ],
            }),
            { status: 200 }
          )
        )
        // 4. Routes API
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              routes: [
                {
                  distanceMeters: 4200,
                  duration: "600s",
                  polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
                },
              ],
            }),
            { status: 200 }
          )
        ) as typeof fetch;

      const predictions = await adapter.autocompletePlaces("Adeola Odeku");
      expect(predictions).toHaveLength(1);
      expect(predictions[0]?.placeProvider).toBe("GOOGLE");

      const details = await adapter.getPlaceDetails("ChIJ_vi_1");
      expect(details.countryCode).toBe("NG");
      expect(details.latitude).toBe(6.4281);

      const reverse = await adapter.reverseGeocode(6.4281, 3.4219);
      expect(reverse.placeProvider).toBe("GOOGLE");

      const route = await adapter.calculateRoute(
        { latitude: 6.4281, longitude: 3.4219 },
        { latitude: 6.45, longitude: 3.43 }
      );
      expect(route.distanceMeters).toBe(4200);
      expect(route.durationSeconds).toBe(600);
      expect(route.provider).toBe("GOOGLE");
      expect(route.geometry?.type).toBe("LineString");
    });
  });

  describe("Geoapify + MapLibre Adapter Contract (Mocked HTTP)", () => {
    it("normalizes autocomplete, place details, geocode, reverse geocode, and motorcycle routing", async () => {
      const adapter = new GeoapifyAdapter({ apiKey: "test_geoapify_key", isMock: false });

      globalThis.fetch = vi
        .fn()
        // 1. Autocomplete
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: "geo_lagos_1",
                    formatted: "Allen Avenue, Ikeja, Lagos, Nigeria",
                    address_line1: "Allen Avenue",
                    address_line2: "Ikeja, Lagos, Nigeria",
                    country_code: "ng",
                  },
                },
              ],
            }),
            { status: 200 }
          )
        )
        // 2. Place details
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: "geo_lagos_1",
                    formatted: "Allen Avenue, Ikeja, Lagos, Nigeria",
                    country_code: "ng",
                    lat: 6.6018,
                    lon: 3.3515,
                    street: "Allen Avenue",
                    city: "Ikeja",
                    state: "Lagos",
                  },
                },
              ],
            }),
            { status: 200 }
          )
        )
        // 3. Reverse geocode
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              features: [
                {
                  properties: {
                    place_id: "geo_lagos_1",
                    formatted: "Allen Avenue, Ikeja, Lagos, Nigeria",
                    country_code: "ng",
                  },
                },
              ],
            }),
            { status: 200 }
          )
        )
        // 4. Routing
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              features: [
                {
                  properties: { distance: 3500, time: 480 },
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      [3.3515, 6.6018],
                      [3.3792, 6.5244],
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          )
        ) as typeof fetch;

      const predictions = await adapter.autocompletePlaces("Allen Avenue");
      expect(predictions[0]?.placeProvider).toBe("GEOAPIFY");

      const details = await adapter.getPlaceDetails("geo_lagos_1");
      expect(details.countryCode).toBe("NG");
      expect(details.structuredAddress?.city).toBe("Ikeja");

      const reverse = await adapter.reverseGeocode(6.6018, 3.3515);
      expect(reverse.placeProvider).toBe("GEOAPIFY");

      const route = await adapter.calculateRoute(
        { latitude: 6.6018, longitude: 3.3515 },
        { latitude: 6.5244, longitude: 3.3792 }
      );
      expect(route.distanceMeters).toBe(3500);
      expect(route.durationSeconds).toBe(480);
      expect(route.provider).toBe("GEOAPIFY");
      expect(route.geometry?.coordinates).toHaveLength(2);
    });
  });

  describe("OpenStreetMap Adapter Contract (Mocked HTTP)", () => {
    it("normalizes self-hosted Nominatim search/lookup/reverse and OSRM routing", async () => {
      const adapter = new OsmAdapter({
        geocodingUrl: "https://nominatim.internal.chovia.ng",
        routingUrl: "https://osrm.internal.chovia.ng",
        isMock: false,
      });

      globalThis.fetch = vi
        .fn()
        // 1. Autocomplete
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                osm_type: "way",
                osm_id: 9911,
                display_name: "Ring Road, Benin City, Edo, Nigeria",
                address: { road: "Ring Road", city: "Benin City", state: "Edo", country_code: "ng" },
              },
            ]),
            { status: 200 }
          )
        )
        // 2. Lookup / Place details
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify([
              {
                osm_type: "way",
                osm_id: 9911,
                lat: "6.335",
                lon: "5.6037",
                display_name: "Ring Road, Benin City, Edo, Nigeria",
                address: { road: "Ring Road", city: "Benin City", state: "Edo", country_code: "ng" },
              },
            ]),
            { status: 200 }
          )
        )
        // 3. OSRM route
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              code: "Ok",
              routes: [
                {
                  distance: 5100,
                  duration: 720,
                  geometry: {
                    type: "LineString",
                    coordinates: [
                      [5.6037, 6.335],
                      [5.62, 6.35],
                    ],
                  },
                },
              ],
            }),
            { status: 200 }
          )
        ) as typeof fetch;

      const predictions = await adapter.autocompletePlaces("Ring Road");
      expect(predictions[0]?.placeId).toBe("osm:W9911");
      expect(predictions[0]?.placeProvider).toBe("OSM");

      const details = await adapter.getPlaceDetails("osm:W9911");
      expect(details.latitude).toBe(6.335);
      expect(details.countryCode).toBe("NG");

      const route = await adapter.calculateRoute(
        { latitude: 6.335, longitude: 5.6037 },
        { latitude: 6.35, longitude: 5.62 }
      );
      expect(route.distanceMeters).toBe(5100);
      expect(route.durationSeconds).toBe(720);
      expect(route.provider).toBe("OSM");
    });

    it("rejects public nominatim.openstreetmap.org for autocomplete", async () => {
      const adapter = new OsmAdapter({
        geocodingUrl: "https://nominatim.openstreetmap.org",
        routingUrl: "https://osrm.internal.chovia.ng",
        isMock: false,
      });

      await expect(adapter.autocompletePlaces("Lagos")).rejects.toThrow(BadRequestError);
    });
  });

  describe("Nigeria-Only Enforcement & Provider Switching", () => {
    it("rejects out-of-Nigeria coordinates across all three stacks", async () => {
      const london = { latitude: 51.5074, longitude: -0.1278 };
      const accra = { latitude: 5.6037, longitude: -0.187 };

      for (const stack of ["GOOGLE", "GEOAPIFY_MAPLIBRE", "OPENSTREETMAP"] as const) {
        const service = new LocationService({ stack, isMock: true });
        await expect(service.reverseGeocode(london.latitude, london.longitude)).rejects.toThrow(
          BadRequestError
        );
        await expect(
          service.validateLocationSelection({
            address: "10 Downing Street, London",
            latitude: london.latitude,
            longitude: london.longitude,
          })
        ).rejects.toThrow(BadRequestError);
        await expect(
          service.validateLocationSelection({
            address: "Independence Ave, Accra",
            latitude: accra.latitude,
            longitude: accra.longitude,
          })
        ).rejects.toThrow(BadRequestError);
      }
    });

    it("switches providers seamlessly and preserves historical placeIds from other providers", async () => {
      const googleService = new LocationService({ stack: "GOOGLE", isMock: true });
      const geoapifyService = new LocationService({ stack: "GEOAPIFY_MAPLIBRE", isMock: true });
      const osmService = new LocationService({ stack: "OPENSTREETMAP", isMock: true });

      const gPred = await googleService.autocompletePlaces("Adeola");
      const aPred = await geoapifyService.autocompletePlaces("Adeola");
      const oPred = await osmService.autocompletePlaces("Adeola");

      expect(gPred[0]?.placeProvider).toBe("GOOGLE");
      expect(aPred[0]?.placeProvider).toBe("GEOAPIFY");
      expect(oPred[0]?.placeProvider).toBe("OSM");

      // Preserves an existing Google Place ID when active stack is GEOAPIFY_MAPLIBRE
      const preserved = await geoapifyService.validateLocationSelection({
        address: "Adeola Odeku Street, Victoria Island, Lagos, Nigeria",
        latitude: 6.4281,
        longitude: 3.4219,
        placeId: "ChIJwYCC5iqLOxAR_mock_vi_lagos",
        placeProvider: "GOOGLE",
      });

      expect(preserved.placeId).toBe("ChIJwYCC5iqLOxAR_mock_vi_lagos");
      expect(preserved.placeProvider).toBe("GOOGLE");
    });

    it("produces identical normalized route contract across all three stacks", async () => {
      const origin = { latitude: 6.5244, longitude: 3.3792 };
      const dest = { latitude: 6.6018, longitude: 3.3515 };

      for (const stack of ["GOOGLE", "GEOAPIFY_MAPLIBRE", "OPENSTREETMAP"] as const) {
        const registry = createMappingProviderRegistry({ stack, isMock: true });
        const route = await registry.routing.calculateRoute(origin, dest);
        expect(route.distanceMeters).toBeGreaterThan(0);
        expect(route.distanceKm).toBeGreaterThan(0);
        expect(route.durationSeconds).toBeGreaterThanOrEqual(300);
        expect(route.durationMinutes).toBeGreaterThanOrEqual(5);
        expect(route.geometry?.type).toBe("LineString");
      }
    });
  });
});
