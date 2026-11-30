import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AppError } from "../common/errors/api-error.js";
import { LocationService } from "../modules/locations/location.service.js";
import { GeoapifyAdapter } from "../modules/locations/providers/geoapify.adapter.js";
import { GoogleMapsAdapter } from "../modules/locations/providers/google-maps.adapter.js";
import { fetchProviderJson } from "../modules/locations/providers/http-client.js";
import { OsmAdapter } from "../modules/locations/providers/osm.adapter.js";

describe("Locations Nearby Search, Capabilities & Error Normalization", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe("Provider Capabilities & Honest Limitations", () => {
    it("reports SUPPORTED for Geoapify and Google when configured, and NOT_CONFIGURED for OSM nearbySearch without OSM_PLACES_URL", () => {
      const geoapify = new GeoapifyAdapter({ apiKey: "geo_key", isMock: false });
      expect(geoapify.getCapabilities()).toEqual({
        autocomplete: "SUPPORTED",
        placeDetails: "SUPPORTED",
        geocode: "SUPPORTED",
        reverseGeocode: "SUPPORTED",
        nearbySearch: "SUPPORTED",
        routing: "SUPPORTED",
      });

      const google = new GoogleMapsAdapter({ apiKey: "goog_key", isMock: false });
      expect(google.getCapabilities().nearbySearch).toBe("SUPPORTED");

      const osmWithoutPlaces = new OsmAdapter({
        geocodingUrl: "https://nominatim.internal.chovia.ng",
        routingUrl: "https://osrm.internal.chovia.ng",
        placesUrl: "",
        isMock: false,
      });
      expect(osmWithoutPlaces.getCapabilities().nearbySearch).toBe("NOT_CONFIGURED");
      expect(osmWithoutPlaces.getCapabilities().geocode).toBe("SUPPORTED");

      const osmWithPlaces = new OsmAdapter({
        geocodingUrl: "https://nominatim.internal.chovia.ng",
        routingUrl: "https://osrm.internal.chovia.ng",
        placesUrl: "https://overpass.internal.chovia.ng/api/interpreter",
        isMock: false,
      });
      expect(osmWithPlaces.getCapabilities().nearbySearch).toBe("SUPPORTED");
    });

    it("throws MAPPING_CAPABILITY_UNSUPPORTED (501) when OSM nearbySearch is called without OSM_PLACES_URL", async () => {
      const osm = new OsmAdapter({ placesUrl: "", isMock: true });
      await expect(
        osm.nearbySearch({ latitude: 6.4281, longitude: 3.4219, radiusMeters: 3000 })
      ).rejects.toMatchObject({
        statusCode: 501,
        code: "MAPPING_CAPABILITY_UNSUPPORTED",
      });
    });

    it("rejects public overpass-api.de for OSM nearbySearch", async () => {
      const osm = new OsmAdapter({
        placesUrl: "https://overpass-api.de/api/interpreter",
        isMock: false,
      });
      await expect(
        osm.nearbySearch({ latitude: 6.4281, longitude: 3.4219, radiusMeters: 3000 })
      ).rejects.toThrow("Public overpass-api.de");
    });
  });

  describe("Cross-Provider Nearby Search Contract (Mocked HTTP)", () => {
    it("normalizes Geoapify /v2/places response into CHOVIA NearbyPlaceResult", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            features: [
              {
                properties: {
                  place_id: "geo_place_1",
                  name: "Yellow Chilli",
                  formatted: "27 Oju Olobun Close, Victoria Island, Lagos, Nigeria",
                  street: "Oju Olobun Close",
                  city: "Lagos",
                  state: "Lagos",
                  country_code: "ng",
                  categories: ["catering.restaurant"],
                  distance: 420,
                  lat: 6.4295,
                  lon: 3.4235,
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

      const adapter = new GeoapifyAdapter({ apiKey: "secret_geo_key", isMock: false });
      const results = await adapter.nearbySearch({
        latitude: 6.4281,
        longitude: 3.4219,
        radiusMeters: 2000,
        category: "restaurant",
        limit: 5,
      });

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        placeId: "geo_place_1",
        placeProvider: "GEOAPIFY",
        name: "Yellow Chilli",
        formattedAddress: "27 Oju Olobun Close, Victoria Island, Lagos, Nigeria",
        latitude: 6.4295,
        longitude: 3.4235,
        category: "restaurant",
        distanceMeters: 420,
        countryCode: "NG",
      });
    });

    it("normalizes Google Places API (New) searchNearby response", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            places: [
              {
                id: "ChIJ_google_nearby_1",
                displayName: { text: "HealthPlus Pharmacy" },
                formattedAddress: "Adeola Odeku St, Victoria Island, Lagos, Nigeria",
                location: { latitude: 6.4285, longitude: 3.4222 },
                primaryType: "pharmacy",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

      const adapter = new GoogleMapsAdapter({ apiKey: "secret_google_key", isMock: false });
      const results = await adapter.nearbySearch({
        latitude: 6.4281,
        longitude: 3.4219,
        radiusMeters: 2000,
        category: "pharmacy",
        limit: 5,
      });

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        placeId: "ChIJ_google_nearby_1",
        placeProvider: "GOOGLE",
        name: "HealthPlus Pharmacy",
        category: "pharmacy",
        countryCode: "NG",
      });
      expect(results[0]?.distanceMeters).toBeGreaterThanOrEqual(0);
    });

    it("normalizes self-hosted OSM Overpass response when OSM_PLACES_URL is configured", async () => {
      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            elements: [
              {
                type: "node",
                id: 987654,
                lat: 6.429,
                lon: 3.4225,
                tags: {
                  name: "Eko Hospital Annex",
                  amenity: "hospital",
                  "addr:street": "Ahmadu Bello Way",
                  "addr:city": "Lagos",
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      ) as typeof fetch;

      const adapter = new OsmAdapter({
        geocodingUrl: "https://nominatim.internal.chovia.ng",
        routingUrl: "https://osrm.internal.chovia.ng",
        placesUrl: "https://overpass.internal.chovia.ng/api/interpreter",
        isMock: false,
      });
      const results = await adapter.nearbySearch({
        latitude: 6.4281,
        longitude: 3.4219,
        radiusMeters: 3000,
        category: "hospital",
        limit: 5,
      });

      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({
        placeId: "osm:N987654",
        placeProvider: "OSM",
        name: "Eko Hospital Annex",
        category: "hospital",
        countryCode: "NG",
      });
    });
  });

  describe("HTTP Provider Error Normalization & Secret Redaction", () => {
    it("maps 401/403 to MAPPING_PROVIDER_AUTH_ERROR without leaking API key", async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValue(new Response("Invalid apiKey=super_secret_123", { status: 401 })) as typeof fetch;

      await expect(
        fetchProviderJson("https://api.geoapify.com/v2/places?apiKey=super_secret_123", {
          providerLabel: "Geoapify Nearby Places",
          retries: 0,
        })
      ).rejects.toSatisfy((err: unknown) => {
        expect(err).toBeInstanceOf(AppError);
        const appErr = err as AppError;
        expect(appErr.statusCode).toBe(502);
        expect(appErr.code).toBe("MAPPING_PROVIDER_AUTH_ERROR");
        expect(appErr.message).not.toContain("super_secret_123");
        return true;
      });
    });

    it("maps 429 to MAPPING_PROVIDER_RATE_LIMITED (503)", async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValue(new Response("Too Many Requests", { status: 429 })) as typeof fetch;

      await expect(
        fetchProviderJson("https://api.geoapify.com/v2/places", {
          providerLabel: "Geoapify Nearby Places",
          retries: 0,
        })
      ).rejects.toMatchObject({
        statusCode: 503,
        code: "MAPPING_PROVIDER_RATE_LIMITED",
      });
    });

    it("maps timeouts to MAPPING_PROVIDER_TIMEOUT (504)", async () => {
      const timeoutErr = new Error("The operation timed out");
      timeoutErr.name = "TimeoutError";
      globalThis.fetch = vi.fn().mockRejectedValue(timeoutErr) as typeof fetch;

      await expect(
        fetchProviderJson("https://api.geoapify.com/v2/places", {
          providerLabel: "Geoapify Nearby Places",
          retries: 0,
        })
      ).rejects.toMatchObject({
        statusCode: 504,
        code: "MAPPING_PROVIDER_TIMEOUT",
      });
    });

    it("maps malformed JSON responses to MAPPING_PROVIDER_INVALID_RESPONSE (502)", async () => {
      globalThis.fetch = vi
        .fn()
        .mockResolvedValue(new Response("{not-json", { status: 200 })) as typeof fetch;

      await expect(
        fetchProviderJson("https://api.geoapify.com/v2/places", {
          providerLabel: "Geoapify Nearby Places",
          retries: 0,
        })
      ).rejects.toMatchObject({
        statusCode: 502,
        code: "MAPPING_PROVIDER_INVALID_RESPONSE",
      });
    });
  });

  describe("LocationService & Fastify Routes", () => {
    it("validates bounds and limits in LocationService.nearbySearch", async () => {
      const service = new LocationService({ stack: "GEOAPIFY_MAPLIBRE", isMock: true });

      const res = await service.nearbySearch({
        latitude: 6.4281,
        longitude: 3.4219,
        radiusMeters: 2000,
        category: "restaurant",
        limit: 5,
      });
      expect(res.provider).toBe("GEOAPIFY");
      expect(res.places.length).toBeGreaterThanOrEqual(1);
      expect(res.places[0]?.category).toBe("restaurant");

      await expect(
        service.nearbySearch({
          latitude: 51.5074,
          longitude: -0.1278,
          radiusMeters: 2000,
        })
      ).rejects.toThrow("outside Nigeria");
    });

    it("exposes GET /api/v1/locations/nearby and GET /api/v1/locations/capabilities", async () => {
      const app = await buildApp();
      await app.ready();

      const capRes = await app.inject({
        method: "GET",
        url: "/api/v1/locations/capabilities",
      });
      expect(capRes.statusCode).toBe(200);
      const capBody = capRes.json();
      expect(capBody).toHaveProperty("stack");
      expect(capBody).toHaveProperty("provider");
      expect(capBody.capabilities).toHaveProperty("nearbySearch");

      const badRadius = await app.inject({
        method: "GET",
        url: "/api/v1/locations/nearby?lat=6.4281&lon=3.4219&radius=-50",
      });
      expect(badRadius.statusCode).toBe(400);

      const nonNigeria = await app.inject({
        method: "GET",
        url: "/api/v1/locations/nearby?lat=51.5074&lon=-0.1278&radius=1000",
      });
      expect(nonNigeria.statusCode).toBe(400);

      await app.close();
    });
  });
});
