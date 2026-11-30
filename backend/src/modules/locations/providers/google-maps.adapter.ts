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

const GOOGLE_NEARBY_TYPE_MAP: Record<NearbyPlaceCategory, string[]> = {
  restaurant: ["restaurant"],
  supermarket: ["supermarket", "grocery_store"],
  pharmacy: ["pharmacy"],
  hospital: ["hospital"],
  fuel: ["gas_station"],
  shopping_mall: ["shopping_mall"],
  landmark: ["tourist_attraction"],
};

const DEFAULT_GOOGLE_NEARBY_TYPES = [
  "restaurant",
  "supermarket",
  "pharmacy",
  "hospital",
  "shopping_mall",
  "tourist_attraction",
];

function extractStructuredAddressFromPlacesV1(
  components?: Array<{ longText?: string; shortText?: string; types?: string[] }>
) {
  const find = (type: string) => components?.find((c) => c.types?.includes(type));
  const streetNumber = find("street_number")?.longText;
  const route = find("route")?.longText;
  const street = [streetNumber, route].filter(Boolean).join(" ") || null;
  const city =
    find("locality")?.longText ??
    find("administrative_area_level_2")?.longText ??
    find("sublocality")?.longText ??
    null;
  const state = find("administrative_area_level_1")?.longText ?? null;
  const postalCode = find("postal_code")?.longText ?? null;
  return { street, city, state, postalCode, countryCode: "NG" };
}

function extractCountryCodeFromLegacyComponents(
  components?: Array<{ short_name?: string; types?: string[] }>
): string | null {
  const country = components?.find((c) => c.types?.includes("country"));
  return country?.short_name?.toUpperCase() ?? null;
}

function extractCountryCodeFromPlacesV1Components(
  components?: Array<{ shortText?: string; types?: string[] }>
): string | null {
  const country = components?.find((c) => c.types?.includes("country"));
  return country?.shortText?.toUpperCase() ?? null;
}

function decodeEncodedPolyline(encoded: string): Array<[number, number]> {
  const coords: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    coords.push([lng / 1e5, lat / 1e5]);
  }

  return coords;
}

export class GoogleMapsAdapter
  implements
    GeocodingProvider,
    PlacesProvider,
    NearbySearchProvider,
    RoutingProvider,
    CapabilityAwareProvider
{
  readonly provider = "GOOGLE" as const;
  private readonly apiKey: string;
  private readonly isMock: boolean;
  private readonly useRoutesApi: boolean;

  constructor(options?: { apiKey?: string; isMock?: boolean; useRoutesApi?: boolean }) {
    this.apiKey = options?.apiKey ?? (env.GOOGLE_MAPS_API_KEY || "");
    this.useRoutesApi = options?.useRoutesApi ?? env.GOOGLE_MAPS_USE_ROUTES_API;

    const isStrictEnv = env.NODE_ENV === "production" || env.NODE_ENV === "staging";
    if (isStrictEnv && options?.isMock !== true) {
      if (!this.apiKey || this.apiKey.startsWith("mock_") || this.apiKey.includes("Placeholder")) {
        throw new Error(
          `Google Maps API key is missing or invalid in ${env.NODE_ENV}. Mock mode is forbidden.`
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

  async autocompletePlaces(
    input: string,
    sessionToken?: string
  ): Promise<PlaceAutocompletePrediction[]> {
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
        placeId: p.placeIdByProvider.GOOGLE,
        placeProvider: "GOOGLE",
        description: p.formattedAddress,
        mainText: p.mainText,
        secondaryText: p.secondaryText,
      }));
    }

    const data = await fetchProviderJson<{
      suggestions?: Array<{
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: {
            mainText?: { text?: string };
            secondaryText?: { text?: string };
          };
        };
      }>;
    }>("https://places.googleapis.com/v1/places:autocomplete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
      },
      body: JSON.stringify({
        input: trimmed,
        includedRegionCodes: ["ng"],
        ...(sessionToken ? { sessionToken } : {}),
      }),
      providerLabel: "Google Places Autocomplete",
    });

    const predictions: PlaceAutocompletePrediction[] = [];
    for (const suggestion of data.suggestions ?? []) {
      const pred = suggestion.placePrediction;
      if (!pred?.placeId || !pred.text?.text) continue;
      predictions.push({
        placeId: pred.placeId,
        placeProvider: "GOOGLE",
        description: pred.text.text,
        mainText: pred.structuredFormat?.mainText?.text ?? pred.text.text,
        secondaryText: pred.structuredFormat?.secondaryText?.text ?? "Nigeria",
      });
    }

    return predictions;
  }

  async getPlaceDetails(placeId: string, sessionToken?: string): Promise<PlaceDetailsResult> {
    const cleanId = placeId.trim();
    if (!cleanId) {
      throw new BadRequestError("placeId is required");
    }

    if (this.isMock) {
      const found =
        MOCK_NIGERIAN_PLACES.find((p) => p.placeIdByProvider.GOOGLE === cleanId) ??
        MOCK_NIGERIAN_PLACES[0]!;
      return {
        placeId: cleanId,
        placeProvider: "GOOGLE",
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

    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(cleanId)}`);
    if (sessionToken) {
      url.searchParams.set("sessionToken", sessionToken);
    }

    const data = await fetchProviderJson<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      addressComponents?: Array<{ longText?: string; shortText?: string; types?: string[] }>;
      viewport?: {
        low?: { latitude?: number; longitude?: number };
        high?: { latitude?: number; longitude?: number };
      };
    }>(url.toString(), {
      method: "GET",
      headers: {
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": "id,displayName,formattedAddress,location,addressComponents,viewport",
      },
      providerLabel: "Google Place Details",
    });

    if (
      !data.formattedAddress ||
      data.location?.latitude === undefined ||
      data.location?.longitude === undefined
    ) {
      throw new BadRequestError("Selected Google Place did not return valid address coordinates");
    }

    const countryCode = extractCountryCodeFromPlacesV1Components(data.addressComponents);
    assertNigeriaCountryCode(countryCode, "Selected location");
    assertNigerianCoordinates(
      { latitude: data.location.latitude, longitude: data.location.longitude },
      "selected place"
    );

    const low = data.viewport?.low;
    const high = data.viewport?.high;
    const hasViewport =
      typeof low?.latitude === "number" &&
      typeof low?.longitude === "number" &&
      typeof high?.latitude === "number" &&
      typeof high?.longitude === "number";

    return {
      placeId: data.id ?? cleanId,
      placeProvider: "GOOGLE",
      ...(data.displayName?.text ? { name: data.displayName.text } : {}),
      formattedAddress: data.formattedAddress,
      latitude: data.location.latitude,
      longitude: data.location.longitude,
      countryCode: "NG",
      structuredAddress: extractStructuredAddressFromPlacesV1(data.addressComponents),
      ...(hasViewport
        ? {
            viewport: {
              southwest: { latitude: low.latitude!, longitude: low.longitude! },
              northeast: { latitude: high.latitude!, longitude: high.longitude! },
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
        placeId: nearest.placeIdByProvider.GOOGLE,
        placeProvider: "GOOGLE",
        countryCode: "NG",
      };
    }

    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("latlng", `${latitude},${longitude}`);
    url.searchParams.set("key", this.apiKey);

    const data = await fetchProviderJson<{
      status: string;
      error_message?: string;
      results: Array<{
        place_id?: string;
        formatted_address: string;
        address_components?: Array<{ short_name?: string; types?: string[] }>;
      }>;
    }>(url.toString(), {
      method: "GET",
      providerLabel: "Google Reverse Geocoding",
    });

    if (data.status !== "OK" || !data.results[0]) {
      throw new BadRequestError(
        `Reverse geocoding failed (${data.status}): ${data.error_message || "No Nigerian address found at these coordinates"}`
      );
    }

    const primary = data.results[0];
    const countryCode = extractCountryCodeFromLegacyComponents(primary.address_components);
    assertNigeriaCountryCode(countryCode, "Coordinates");

    return {
      latitude,
      longitude,
      formattedAddress: primary.formatted_address,
      placeId: primary.place_id ?? null,
      placeProvider: "GOOGLE",
      countryCode: "NG",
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
          placeId: matched.placeIdByProvider.GOOGLE,
          placeProvider: "GOOGLE",
          countryCode: "NG",
        };
      }
      return {
        latitude: 6.5244,
        longitude: 3.3792,
        formattedAddress: trimmed,
        placeId: "ChIJwYCC5iqLOxAR_mock_lagos",
        placeProvider: "GOOGLE",
        countryCode: "NG",
      };
    }

    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", trimmed);
    url.searchParams.set("components", "country:NG");
    url.searchParams.set("key", this.apiKey);

    const data = await fetchProviderJson<{
      status: string;
      error_message?: string;
      results: Array<{
        place_id?: string;
        geometry: { location: { lat: number; lng: number } };
        formatted_address: string;
        address_components?: Array<{ short_name?: string; types?: string[] }>;
      }>;
    }>(url.toString(), {
      method: "GET",
      providerLabel: "Google Geocoding",
    });

    if (data.status !== "OK" || !data.results[0]) {
      throw new BadRequestError(
        `Geocoding failed (${data.status}) for address "${trimmed}": ${data.error_message || "Address could not be resolved in Nigeria"}`
      );
    }

    const primary = data.results[0];
    const countryCode = extractCountryCodeFromLegacyComponents(primary.address_components);
    assertNigeriaCountryCode(countryCode, `Address "${trimmed}"`);
    assertNigerianCoordinates(
      { latitude: primary.geometry.location.lat, longitude: primary.geometry.location.lng },
      "geocoded address"
    );

    return {
      latitude: primary.geometry.location.lat,
      longitude: primary.geometry.location.lng,
      formattedAddress: primary.formatted_address,
      placeId: primary.place_id ?? null,
      placeProvider: "GOOGLE",
      countryCode: "NG",
    };
  }

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    validateCoordinates(origin, "origin");
    validateCoordinates(destination, "destination");

    if (this.isMock) {
      return buildHaversineFallbackRoute(origin, destination, "GOOGLE");
    }

    if (this.useRoutesApi) {
      try {
        const data = await fetchProviderJson<{
          routes?: Array<{
            distanceMeters?: number;
            duration?: string;
            polyline?: { encodedPolyline?: string };
          }>;
        }>("https://routes.googleapis.com/directions/v2:computeRoutes", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": this.apiKey,
            "X-Goog-FieldMask":
              "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
          },
          body: JSON.stringify({
            origin: {
              location: {
                latLng: { latitude: origin.latitude, longitude: origin.longitude },
              },
            },
            destination: {
              location: {
                latLng: { latitude: destination.latitude, longitude: destination.longitude },
              },
            },
            travelMode: "TWO_WHEELER",
          }),
          providerLabel: "Google Routes API",
        });

        const primaryRoute = data.routes?.[0];
        if (primaryRoute?.distanceMeters !== undefined) {
          const distanceMeters = primaryRoute.distanceMeters;
          const distanceKm = Math.round((distanceMeters / 1000) * 100) / 100;
          const durationSeconds = primaryRoute.duration
            ? Number.parseInt(primaryRoute.duration.replace("s", ""), 10)
            : Math.round(distanceKm * 144);
          const durationMinutes = Math.max(5, Math.round(durationSeconds / 60));
          const encoded = primaryRoute.polyline?.encodedPolyline;

          return {
            distanceMeters,
            distanceKm,
            durationSeconds,
            durationMinutes,
            geometry: encoded
              ? { type: "LineString", coordinates: decodeEncodedPolyline(encoded) }
              : null,
            distanceSource: "GOOGLE_ROUTES_API",
            provider: "GOOGLE",
          };
        }
      } catch (error) {
        if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
          const message = error instanceof Error ? error.message : "Routing API failure";
          throw new Error(
            `Route calculation failed in ${env.NODE_ENV}: ${message}. Silent fallback is forbidden.`,
            { cause: error }
          );
        }
      }
    } else if (env.NODE_ENV === "production" || env.NODE_ENV === "staging") {
      throw new Error(`GOOGLE_MAPS_USE_ROUTES_API must be enabled in ${env.NODE_ENV}.`);
    }

    return buildHaversineFallbackRoute(origin, destination, "GOOGLE");
  }

  async nearbySearch(params: NearbySearchParams): Promise<NearbyPlaceResult[]> {
    assertNigerianCoordinates(
      { latitude: params.latitude, longitude: params.longitude },
      "nearby search"
    );

    if (this.isMock) {
      return buildMockNearbyResults(params, "GOOGLE");
    }

    const radiusMeters = Math.min(params.radiusMeters ?? 3000, 50_000);
    const limit = Math.min(params.limit ?? 10, 20);
    const includedTypes = params.category
      ? GOOGLE_NEARBY_TYPE_MAP[params.category]
      : DEFAULT_GOOGLE_NEARBY_TYPES;

    const data = await fetchProviderJson<{
      places?: Array<{
        id?: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude?: number; longitude?: number };
        primaryType?: string;
        types?: string[];
      }>;
    }>("https://places.googleapis.com/v1/places:searchNearby", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.types",
      },
      body: JSON.stringify({
        includedTypes,
        maxResultCount: limit,
        rankPreference: "DISTANCE",
        locationRestriction: {
          circle: {
            center: {
              latitude: params.latitude,
              longitude: params.longitude,
            },
            radius: radiusMeters,
          },
        },
      }),
      providerLabel: "Google Nearby Search",
    });

    const keyword = params.keyword?.trim().toLowerCase();
    const results: NearbyPlaceResult[] = [];
    for (const place of data.places ?? []) {
      const lat = place.location?.latitude;
      const lng = place.location?.longitude;
      if (!place.id || typeof lat !== "number" || typeof lng !== "number") continue;

      const name = place.displayName?.text ?? place.formattedAddress ?? "Unnamed Place";
      const formattedAddress = place.formattedAddress ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}, Nigeria`;
      if (
        keyword &&
        !name.toLowerCase().includes(keyword) &&
        !formattedAddress.toLowerCase().includes(keyword)
      ) {
        continue;
      }

      const distanceMeters = Math.round(
        calculateHaversineDistanceKm(params.latitude, params.longitude, lat, lng) * 1000
      );

      results.push({
        placeId: place.id,
        placeProvider: "GOOGLE",
        name,
        formattedAddress,
        latitude: lat,
        longitude: lng,
        category: params.category ?? place.primaryType ?? place.types?.[0] ?? null,
        distanceMeters,
        countryCode: "NG",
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
