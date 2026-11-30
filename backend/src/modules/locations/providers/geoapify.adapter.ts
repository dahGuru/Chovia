import { BadRequestError } from "../../../common/errors/api-error.js";
import { env } from "../../../config/env.js";
import { calculateHaversineDistanceKm } from "../../../utils/geo.js";
import {
  MOCK_NIGERIAN_PLACES,
  assertNigeriaCountryCode,
  assertNigerianCoordinates,
  buildHaversineFallbackRoute,
  buildMockNearbyResults,
  validateCoordinates,
} from "../nigeria-bounds.js";
import { fetchProviderJson } from "./http-client.js";
import type {
  CapabilityAwareProvider,
  GeoCoordinates,
  GeocodeResult,
  GeocodingProvider,
  NearbyPlaceCategory,
  NearbyPlaceResult,
  NearbySearchParams,
  NearbySearchProvider,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  PlacesProvider,
  ProviderCapabilityMap,
  RouteCalculationResult,
  RoutingProvider,
} from "./mapping-provider.interface.js";

const GEOAPIFY_CATEGORY_MAP: Record<NearbyPlaceCategory, string> = {
  restaurant: "catering.restaurant",
  supermarket: "commercial.supermarket",
  pharmacy: "healthcare.pharmacy",
  hospital: "healthcare.hospital",
  fuel: "service.vehicle.fuel",
  shopping_mall: "commercial.shopping_mall",
  landmark: "tourism.sights",
};

const DEFAULT_GEOAPIFY_CATEGORIES =
  "catering.restaurant,commercial.supermarket,healthcare.pharmacy,healthcare.hospital,commercial.shopping_mall,tourism.sights";

interface GeoapifyFeature {
  properties?: {
    place_id?: string;
    name?: string;
    formatted?: string;
    address_line1?: string;
    address_line2?: string;
    street?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country_code?: string;
    categories?: string[];
    distance?: number;
    lat?: number;
    lon?: number;
  };
  bbox?: [number, number, number, number];
  geometry?: {
    type?: string;
    coordinates?: [number, number];
  };
}

function extractFeatureCoords(feature: GeoapifyFeature): GeoCoordinates | null {
  const lat = feature.properties?.lat ?? feature.geometry?.coordinates?.[1];
  const lon = feature.properties?.lon ?? feature.geometry?.coordinates?.[0];
  if (typeof lat === "number" && typeof lon === "number") {
    return { latitude: lat, longitude: lon };
  }
  return null;
}

export class GeoapifyAdapter
  implements
    GeocodingProvider,
    PlacesProvider,
    NearbySearchProvider,
    RoutingProvider,
    CapabilityAwareProvider
{
  readonly provider = "GEOAPIFY" as const;
  private readonly apiKey: string;
  private readonly isMock: boolean;

  constructor(options?: { apiKey?: string; isMock?: boolean }) {
    this.apiKey = options?.apiKey ?? (env.GEOAPIFY_API_KEY || "");

    const isStrictEnv = env.NODE_ENV === "production" || env.NODE_ENV === "staging";
    if (isStrictEnv && options?.isMock !== true) {
      if (!this.apiKey || this.apiKey.startsWith("mock_") || this.apiKey.includes("Placeholder")) {
        throw new Error(
          `GEOAPIFY_API_KEY is missing or invalid in ${env.NODE_ENV}. Mock mode is forbidden.`
        );
      }
      this.isMock = false;
    } else if (options?.isMock !== undefined) {
      this.isMock = options.isMock;
    } else {
      this.isMock =
        Boolean(env.MOCK_INTEGRATIONS) ||
        env.NODE_ENV === "test" ||
        !this.apiKey ||
        this.apiKey.startsWith("mock_") ||
        this.apiKey.includes("Placeholder");
    }
  }

  async autocompletePlaces(input: string): Promise<PlaceAutocompletePrediction[]> {
    const trimmed = input.trim();
    if (trimmed.length < 2) {
      return [];
    }

    if (this.isMock) {
      const q = trimmed.toLowerCase();
      const matched = MOCK_NIGERIAN_PLACES.filter(
        (p) =>
          p.formattedAddress.toLowerCase().includes(q) ||
          p.mainText.toLowerCase().includes(q) ||
          p.secondaryText.toLowerCase().includes(q)
      );
      const list = matched.length > 0 ? matched : MOCK_NIGERIAN_PLACES.slice(0, 3);
      return list.map((p) => ({
        placeId: p.placeIdByProvider.GEOAPIFY,
        placeProvider: "GEOAPIFY",
        description: p.formattedAddress,
        mainText: p.mainText,
        secondaryText: p.secondaryText,
      }));
    }

    const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
    url.searchParams.set("text", trimmed);
    url.searchParams.set("filter", "countrycode:ng");
    url.searchParams.set("limit", "8");
    url.searchParams.set("apiKey", this.apiKey);

    const data = await fetchProviderJson<{ features?: GeoapifyFeature[] }>(url.toString(), {
      method: "GET",
      providerLabel: "Geoapify Autocomplete",
    });

    const predictions: PlaceAutocompletePrediction[] = [];
    for (const feature of data.features ?? []) {
      const props = feature.properties;
      if (!props?.place_id || !props.formatted) continue;
      if (props.country_code && props.country_code.toLowerCase() !== "ng") continue;
      predictions.push({
        placeId: props.place_id,
        placeProvider: "GEOAPIFY",
        description: props.formatted,
        mainText: props.address_line1 ?? props.street ?? props.formatted,
        secondaryText: props.address_line2 ?? [props.city, props.state, "Nigeria"].filter(Boolean).join(", "),
      });
    }

    return predictions;
  }

  async getPlaceDetails(placeId: string): Promise<PlaceDetailsResult> {
    const cleanId = placeId.trim();
    if (!cleanId) {
      throw new BadRequestError("placeId is required");
    }

    if (this.isMock) {
      const found =
        MOCK_NIGERIAN_PLACES.find((p) => p.placeIdByProvider.GEOAPIFY === cleanId) ??
        MOCK_NIGERIAN_PLACES[0]!;
      return {
        placeId: cleanId,
        placeProvider: "GEOAPIFY",
        formattedAddress: found.formattedAddress,
        latitude: found.latitude,
        longitude: found.longitude,
        countryCode: "NG",
        structuredAddress: {
          street: found.street,
          city: found.city,
          state: found.state,
          countryCode: "NG",
        },
      };
    }

    const url = new URL("https://api.geoapify.com/v2/place-details");
    url.searchParams.set("id", cleanId);
    url.searchParams.set("apiKey", this.apiKey);

    const data = await fetchProviderJson<{ features?: GeoapifyFeature[] }>(url.toString(), {
      method: "GET",
      providerLabel: "Geoapify Place Details",
    });

    const feature = data.features?.[0];
    const props = feature?.properties;
    const coords = feature ? extractFeatureCoords(feature) : null;
    if (!props?.formatted || !coords) {
      throw new BadRequestError("Selected Geoapify place did not return valid address coordinates");
    }

    assertNigeriaCountryCode(props.country_code, "Selected location");
    assertNigerianCoordinates(coords, "selected place");

    return {
      placeId: props.place_id ?? cleanId,
      placeProvider: "GEOAPIFY",
      ...(props.name ? { name: props.name } : {}),
      formattedAddress: props.formatted,
      latitude: coords.latitude,
      longitude: coords.longitude,
      countryCode: "NG",
      structuredAddress: {
        street: props.street ?? null,
        city: props.city ?? null,
        state: props.state ?? null,
        postalCode: props.postcode ?? null,
        countryCode: "NG",
      },
      ...(Array.isArray(feature?.bbox) && feature.bbox.length === 4
        ? {
            viewport: {
              southwest: { latitude: feature.bbox[1], longitude: feature.bbox[0] },
              northeast: { latitude: feature.bbox[3], longitude: feature.bbox[2] },
            },
          }
        : {}),
    };
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<GeocodeResult> {
    assertNigerianCoordinates({ latitude, longitude }, "reverse geocoding");

    if (this.isMock) {
      let nearest = MOCK_NIGERIAN_PLACES[0]!;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const candidate of MOCK_NIGERIAN_PLACES) {
        const d = calculateHaversineDistanceKm(
          latitude,
          longitude,
          candidate.latitude,
          candidate.longitude
        );
        if (d < bestDist) {
          bestDist = d;
          nearest = candidate;
        }
      }
      return {
        latitude,
        longitude,
        formattedAddress:
          bestDist < 15
            ? nearest.formattedAddress
            : `${latitude.toFixed(5)}, ${longitude.toFixed(5)}, Nigeria`,
        placeId: nearest.placeIdByProvider.GEOAPIFY,
        placeProvider: "GEOAPIFY",
        countryCode: "NG",
      };
    }

    const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("apiKey", this.apiKey);

    const data = await fetchProviderJson<{ features?: GeoapifyFeature[] }>(url.toString(), {
      method: "GET",
      providerLabel: "Geoapify Reverse Geocoding",
    });

    const primary = data.features?.[0];
    const props = primary?.properties;
    if (!props?.formatted) {
      throw new BadRequestError("No Nigerian address found at these coordinates");
    }

    assertNigeriaCountryCode(props.country_code, "Coordinates");

    return {
      latitude,
      longitude,
      formattedAddress: props.formatted,
      placeId: props.place_id ?? null,
      placeProvider: "GEOAPIFY",
      countryCode: "NG",
      structuredAddress: {
        street: props.street ?? null,
        city: props.city ?? null,
        state: props.state ?? null,
        postalCode: props.postcode ?? null,
        countryCode: "NG",
      },
    };
  }

  async geocode(address: string): Promise<GeocodeResult> {
    const trimmed = address.trim();
    if (!trimmed) {
      throw new BadRequestError("Address cannot be empty for geocoding");
    }

    if (this.isMock) {
      const lower = trimmed.toLowerCase();
      const matched = MOCK_NIGERIAN_PLACES.find(
        (p) =>
          lower.includes(p.mainText.toLowerCase()) ||
          p.formattedAddress.toLowerCase().includes(lower)
      );
      if (matched) {
        return {
          latitude: matched.latitude,
          longitude: matched.longitude,
          formattedAddress: matched.formattedAddress,
          placeId: matched.placeIdByProvider.GEOAPIFY,
          placeProvider: "GEOAPIFY",
          countryCode: "NG",
        };
      }
      return {
        latitude: 6.5244,
        longitude: 3.3792,
        formattedAddress: trimmed,
        placeId: "geoapify_mock_lagos",
        placeProvider: "GEOAPIFY",
        countryCode: "NG",
      };
    }

    const url = new URL("https://api.geoapify.com/v1/geocode/search");
    url.searchParams.set("text", trimmed);
    url.searchParams.set("filter", "countrycode:ng");
    url.searchParams.set("limit", "1");
    url.searchParams.set("apiKey", this.apiKey);

    const data = await fetchProviderJson<{ features?: GeoapifyFeature[] }>(url.toString(), {
      method: "GET",
      providerLabel: "Geoapify Geocoding",
    });

    const primary = data.features?.[0];
    const props = primary?.properties;
    const coords = primary ? extractFeatureCoords(primary) : null;
    if (!props?.formatted || !coords) {
      throw new BadRequestError(`Address "${trimmed}" could not be resolved in Nigeria`);
    }

    assertNigeriaCountryCode(props.country_code, `Address "${trimmed}"`);
    assertNigerianCoordinates(coords, "geocoded address");

    return {
      latitude: coords.latitude,
      longitude: coords.longitude,
      formattedAddress: props.formatted,
      placeId: props.place_id ?? null,
      placeProvider: "GEOAPIFY",
      countryCode: "NG",
      structuredAddress: {
        street: props.street ?? null,
        city: props.city ?? null,
        state: props.state ?? null,
        postalCode: props.postcode ?? null,
        countryCode: "NG",
      },
    };
  }

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    validateCoordinates(origin, "origin");
    validateCoordinates(destination, "destination");

    if (this.isMock) {
      return buildHaversineFallbackRoute(origin, destination, "GEOAPIFY");
    }

    const url = new URL("https://api.geoapify.com/v1/routing");
    url.searchParams.set(
      "waypoints",
      `${origin.latitude},${origin.longitude}|${destination.latitude},${destination.longitude}`
    );
    url.searchParams.set("mode", "motorcycle");
    url.searchParams.set("apiKey", this.apiKey);

    try {
      const data = await fetchProviderJson<{
        features?: Array<{
          properties?: { distance?: number; time?: number };
          geometry?: { type?: string; coordinates?: Array<Array<[number, number]>> | Array<[number, number]> };
        }>;
      }>(url.toString(), {
        method: "GET",
        providerLabel: "Geoapify Routing",
      });

      const route = data.features?.[0];
      const distanceMeters = route?.properties?.distance;
      const timeSeconds = route?.properties?.time;

      if (typeof distanceMeters === "number" && distanceMeters >= 0) {
        const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;
        const durationSeconds =
          typeof timeSeconds === "number" ? Math.round(timeSeconds) : Math.round(distanceKm * 144);
        const durationMinutes = Math.max(5, Math.round(durationSeconds / 60));

        let lineCoords: Array<[number, number]> | null = null;
        if (route?.geometry?.type === "MultiLineString" && Array.isArray(route.geometry.coordinates)) {
          lineCoords = (route.geometry.coordinates as Array<Array<[number, number]>>).flat();
        } else if (route?.geometry?.type === "LineString" && Array.isArray(route.geometry.coordinates)) {
          lineCoords = route.geometry.coordinates as Array<[number, number]>;
        }

        return {
          distanceMeters: Math.round(distanceMeters),
          distanceKm,
          durationSeconds,
          durationMinutes,
          geometry: lineCoords && lineCoords.length >= 2 ? { type: "LineString", coordinates: lineCoords } : null,
          distanceSource: "GEOAPIFY_ROUTING_API",
          provider: "GEOAPIFY",
        };
      }
    } catch (error) {
      if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
        throw error;
      }
    }

    return buildHaversineFallbackRoute(origin, destination, "GEOAPIFY");
  }

  async nearbySearch(params: NearbySearchParams): Promise<NearbyPlaceResult[]> {
    assertNigerianCoordinates(
      { latitude: params.latitude, longitude: params.longitude },
      "nearby search"
    );

    if (this.isMock) {
      return buildMockNearbyResults(params, "GEOAPIFY");
    }

    const radiusMeters = params.radiusMeters ?? 3000;
    const limit = params.limit ?? 10;
    const categories = params.category
      ? GEOAPIFY_CATEGORY_MAP[params.category]
      : DEFAULT_GEOAPIFY_CATEGORIES;

    const url = new URL("https://api.geoapify.com/v2/places");
    url.searchParams.set("categories", categories);
    url.searchParams.set("filter", `circle:${params.longitude},${params.latitude},${radiusMeters}`);
    url.searchParams.set("bias", `proximity:${params.longitude},${params.latitude}`);
    if (params.keyword?.trim()) {
      url.searchParams.set("name", params.keyword.trim());
    }
    url.searchParams.set("limit", String(limit));
    url.searchParams.set("apiKey", this.apiKey);

    const data = await fetchProviderJson<{ features?: GeoapifyFeature[] }>(url.toString(), {
      method: "GET",
      providerLabel: "Geoapify Nearby Places",
    });

    const results: NearbyPlaceResult[] = [];
    for (const feature of data.features ?? []) {
      const props = feature.properties;
      const coords = extractFeatureCoords(feature);
      if (!props?.place_id || !coords) continue;
      if (props.country_code && props.country_code.toLowerCase() !== "ng") continue;

      const distanceMeters =
        typeof props.distance === "number" && Number.isFinite(props.distance)
          ? Math.round(props.distance)
          : Math.round(
              calculateHaversineDistanceKm(
                params.latitude,
                params.longitude,
                coords.latitude,
                coords.longitude
              ) * 1000
            );

      if (distanceMeters > radiusMeters) continue;

      const displayName =
        props.name ?? props.address_line1 ?? props.street ?? props.formatted ?? "Unnamed Place";
      const formattedAddress =
        props.formatted ??
        [props.address_line1, props.address_line2, props.city, props.state, "Nigeria"]
          .filter(Boolean)
          .join(", ");

      results.push({
        placeId: props.place_id,
        placeProvider: "GEOAPIFY",
        name: displayName,
        formattedAddress,
        latitude: coords.latitude,
        longitude: coords.longitude,
        category: params.category ?? props.categories?.[0] ?? null,
        distanceMeters,
        countryCode: "NG",
        structuredAddress: {
          street: props.street ?? null,
          city: props.city ?? null,
          state: props.state ?? null,
          postalCode: props.postcode ?? null,
          countryCode: "NG",
        },
      });
    }

    return results.slice(0, limit);
  }

  getCapabilities(): ProviderCapabilityMap {
    const status = this.isMock || Boolean(this.apiKey) ? "SUPPORTED" : "NOT_CONFIGURED";
    return {
      autocomplete: status,
      placeDetails: status,
      geocode: status,
      reverseGeocode: status,
      nearbySearch: status,
      routing: status,
    };
  }
}
