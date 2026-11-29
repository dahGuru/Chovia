import { BadRequestError } from "../../../common/errors/api-error.js";
import { env } from "../../../config/env.js";
import { calculateHaversineDistanceKm } from "../../../utils/geo.js";
import {
  MOCK_NIGERIAN_PLACES,
  assertNigeriaCountryCode,
  assertNigerianCoordinates,
  buildHaversineFallbackRoute,
  validateCoordinates,
} from "../nigeria-bounds.js";
import { fetchProviderJson } from "./http-client.js";
import type {
  GeoCoordinates,
  GeocodeResult,
  GeocodingProvider,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  PlacesProvider,
  RouteCalculationResult,
  RoutingProvider,
} from "./mapping-provider.interface.js";

interface NominatimResult {
  place_id?: number | string;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  address?: {
    road?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    postcode?: string;
    country_code?: string;
  };
}

function buildOsmPlaceId(item: NominatimResult): string {
  if (item.osm_type && item.osm_id !== undefined) {
    const prefix = item.osm_type[0]?.toUpperCase() ?? "N";
    return `osm:${prefix}${item.osm_id}`;
  }
  return `osm:${item.place_id ?? "unknown"}`;
}

export class OsmAdapter implements GeocodingProvider, PlacesProvider, RoutingProvider {
  readonly provider = "OSM" as const;
  private readonly geocodingUrl: string;
  private readonly routingUrl: string;
  private readonly userAgent: string;
  private readonly isMock: boolean;

  constructor(options?: {
    geocodingUrl?: string;
    routingUrl?: string;
    userAgent?: string;
    isMock?: boolean;
  }) {
    this.geocodingUrl = (options?.geocodingUrl ?? (env.OSM_GEOCODING_URL || "")).replace(/\/+$/, "");
    this.routingUrl = (options?.routingUrl ?? (env.OSM_ROUTING_URL || "")).replace(/\/+$/, "");
    this.userAgent = options?.userAgent ?? env.OSM_USER_AGENT;

    const isStrictEnv = env.NODE_ENV === "production" || env.NODE_ENV === "staging";
    if (isStrictEnv && options?.isMock !== true) {
      if (!this.geocodingUrl || !this.routingUrl) {
        throw new Error(
          `OSM_GEOCODING_URL and OSM_ROUTING_URL are required in ${env.NODE_ENV} when MAP_STACK=OPENSTREETMAP.`
        );
      }
      if (this.geocodingUrl.includes("nominatim.openstreetmap.org")) {
        throw new Error(
          `Public nominatim.openstreetmap.org is forbidden in ${env.NODE_ENV}. Configure a self-hosted Nominatim/Pelias/Photon service.`
        );
      }
      this.isMock = false;
    } else if (options?.isMock !== undefined) {
      this.isMock = options.isMock;
    } else {
      this.isMock =
        Boolean(env.MOCK_INTEGRATIONS) ||
        env.NODE_ENV === "test" ||
        !this.geocodingUrl ||
        !this.routingUrl;
    }
  }

  private assertNotPublicNominatim(): void {
    if (this.geocodingUrl.includes("nominatim.openstreetmap.org")) {
      throw new BadRequestError(
        "Public nominatim.openstreetmap.org cannot be used for application autocomplete. Configure a self-hosted OSM geocoding endpoint."
      );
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
        placeId: p.placeIdByProvider.OSM,
        placeProvider: "OSM",
        description: p.formattedAddress,
        mainText: p.mainText,
        secondaryText: p.secondaryText,
      }));
    }

    this.assertNotPublicNominatim();

    const url = new URL(`${this.geocodingUrl}/search`);
    url.searchParams.set("q", trimmed);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "ng");
    url.searchParams.set("limit", "8");

    const results = await fetchProviderJson<NominatimResult[]>(url.toString(), {
      method: "GET",
      headers: { "User-Agent": this.userAgent },
      providerLabel: "OSM Geocoding Search",
    });

    const predictions: PlaceAutocompletePrediction[] = [];
    for (const item of results ?? []) {
      if (!item.display_name) continue;
      if (item.address?.country_code && item.address.country_code.toLowerCase() !== "ng") continue;
      const parts = item.display_name.split(",").map((s) => s.trim());
      predictions.push({
        placeId: buildOsmPlaceId(item),
        placeProvider: "OSM",
        description: item.display_name,
        mainText: item.address?.road ?? parts[0] ?? item.display_name,
        secondaryText: parts.slice(1).join(", ") || "Nigeria",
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
        MOCK_NIGERIAN_PLACES.find((p) => p.placeIdByProvider.OSM === cleanId) ??
        MOCK_NIGERIAN_PLACES[0]!;
      return {
        placeId: cleanId,
        placeProvider: "OSM",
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

    this.assertNotPublicNominatim();

    const osmIdParam = cleanId.startsWith("osm:") ? cleanId.slice(4) : cleanId;
    const url = new URL(`${this.geocodingUrl}/lookup`);
    url.searchParams.set("osm_ids", osmIdParam);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");

    const results = await fetchProviderJson<NominatimResult[]>(url.toString(), {
      method: "GET",
      headers: { "User-Agent": this.userAgent },
      providerLabel: "OSM Place Lookup",
    });

    const item = results?.[0];
    const lat = item?.lat ? Number.parseFloat(item.lat) : Number.NaN;
    const lon = item?.lon ? Number.parseFloat(item.lon) : Number.NaN;

    if (!item?.display_name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      throw new BadRequestError("Selected OSM place did not return valid address coordinates");
    }

    assertNigeriaCountryCode(item.address?.country_code, "Selected location");
    assertNigerianCoordinates({ latitude: lat, longitude: lon }, "selected place");

    return {
      placeId: buildOsmPlaceId(item),
      placeProvider: "OSM",
      formattedAddress: item.display_name,
      latitude: lat,
      longitude: lon,
      countryCode: "NG",
      structuredAddress: {
        street: item.address?.road ?? null,
        city: item.address?.city ?? item.address?.town ?? item.address?.village ?? null,
        state: item.address?.state ?? null,
        postalCode: item.address?.postcode ?? null,
        countryCode: "NG",
      },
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
        placeId: nearest.placeIdByProvider.OSM,
        placeProvider: "OSM",
        countryCode: "NG",
      };
    }

    this.assertNotPublicNominatim();

    const url = new URL(`${this.geocodingUrl}/reverse`);
    url.searchParams.set("lat", String(latitude));
    url.searchParams.set("lon", String(longitude));
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");

    const item = await fetchProviderJson<NominatimResult>(url.toString(), {
      method: "GET",
      headers: { "User-Agent": this.userAgent },
      providerLabel: "OSM Reverse Geocoding",
    });

    if (!item?.display_name) {
      throw new BadRequestError("No Nigerian address found at these coordinates");
    }

    assertNigeriaCountryCode(item.address?.country_code, "Coordinates");

    return {
      latitude,
      longitude,
      formattedAddress: item.display_name,
      placeId: buildOsmPlaceId(item),
      placeProvider: "OSM",
      countryCode: "NG",
      structuredAddress: {
        street: item.address?.road ?? null,
        city: item.address?.city ?? item.address?.town ?? item.address?.village ?? null,
        state: item.address?.state ?? null,
        postalCode: item.address?.postcode ?? null,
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
          placeId: matched.placeIdByProvider.OSM,
          placeProvider: "OSM",
          countryCode: "NG",
        };
      }
      return {
        latitude: 6.5244,
        longitude: 3.3792,
        formattedAddress: trimmed,
        placeId: "osm_node_mock_lagos",
        placeProvider: "OSM",
        countryCode: "NG",
      };
    }

    this.assertNotPublicNominatim();

    const url = new URL(`${this.geocodingUrl}/search`);
    url.searchParams.set("q", trimmed);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("countrycodes", "ng");
    url.searchParams.set("limit", "1");

    const results = await fetchProviderJson<NominatimResult[]>(url.toString(), {
      method: "GET",
      headers: { "User-Agent": this.userAgent },
      providerLabel: "OSM Geocoding",
    });

    const item = results?.[0];
    const lat = item?.lat ? Number.parseFloat(item.lat) : Number.NaN;
    const lon = item?.lon ? Number.parseFloat(item.lon) : Number.NaN;

    if (!item?.display_name || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      throw new BadRequestError(`Address "${trimmed}" could not be resolved in Nigeria`);
    }

    assertNigeriaCountryCode(item.address?.country_code, `Address "${trimmed}"`);
    assertNigerianCoordinates({ latitude: lat, longitude: lon }, "geocoded address");

    return {
      latitude: lat,
      longitude: lon,
      formattedAddress: item.display_name,
      placeId: buildOsmPlaceId(item),
      placeProvider: "OSM",
      countryCode: "NG",
      structuredAddress: {
        street: item.address?.road ?? null,
        city: item.address?.city ?? item.address?.town ?? item.address?.village ?? null,
        state: item.address?.state ?? null,
        postalCode: item.address?.postcode ?? null,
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
      return buildHaversineFallbackRoute(origin, destination, "OSM");
    }

    const url = new URL(
      `${this.routingUrl}/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`
    );
    url.searchParams.set("overview", "full");
    url.searchParams.set("geometries", "geojson");

    try {
      const data = await fetchProviderJson<{
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { type?: string; coordinates?: Array<[number, number]> };
        }>;
      }>(url.toString(), {
        method: "GET",
        providerLabel: "OSM OSRM Routing",
      });

      const primary = data.routes?.[0];
      if (data.code === "Ok" && typeof primary?.distance === "number") {
        const distanceMeters = Math.round(primary.distance);
        const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;
        const durationSeconds =
          typeof primary.duration === "number"
            ? Math.round(primary.duration)
            : Math.round(distanceKm * 144);
        const durationMinutes = Math.max(5, Math.round(durationSeconds / 60));

        return {
          distanceMeters,
          distanceKm,
          durationSeconds,
          durationMinutes,
          geometry:
            primary.geometry?.type === "LineString" && Array.isArray(primary.geometry.coordinates)
              ? { type: "LineString", coordinates: primary.geometry.coordinates }
              : null,
          distanceSource: "OSM_OSRM_ROUTING",
          provider: "OSM",
        };
      }
    } catch (error) {
      if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
        throw error;
      }
    }

    return buildHaversineFallbackRoute(origin, destination, "OSM");
  }
}
