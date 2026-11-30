import { createHash } from "node:crypto";
import { BadRequestError } from "../../common/errors/api-error.js";
import { redis } from "../../cache/redis.js";
import { env } from "../../config/env.js";
import { calculateHaversineDistanceKm } from "../../utils/geo.js";
import { createMappingProviderRegistry } from "./map.config.js";
import { assertNigerianCoordinates, validateCoordinates } from "./nigeria-bounds.js";
import type {
  GeoCoordinates,
  GeocodeResult,
  MapClientConfig,
  MapStack,
  MappingProviderRegistry,
  NearbyPlaceResult,
  NearbySearchParams,
  NearbySearchResponse,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  ProviderCapabilityMap,
  RouteCalculationResult,
  ValidateLocationSelectionInput,
  ValidatedLocationSelection,
} from "./providers/mapping-provider.interface.js";

const CACHE_TTL_SECONDS = {
  autocomplete: 300,
  placeDetails: 86_400,
  geocode: 86_400,
  reverseGeocode: 3_600,
  nearbySearch: 300,
  route: 600,
} as const;

function roundCoordForCache(value: number, precision = 4): string {
  return value.toFixed(precision);
}

function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

export class LocationService {
  private readonly registry: MappingProviderRegistry;
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly isMock: boolean;

  constructor(options?: {
    registry?: MappingProviderRegistry;
    stack?: MapStack;
    isMock?: boolean;
  }) {
    this.isMock =
      options?.isMock ?? (Boolean(env.MOCK_INTEGRATIONS) || env.NODE_ENV === "test");
    this.registry =
      options?.registry ??
      createMappingProviderRegistry({
        ...(options?.stack !== undefined ? { stack: options.stack } : {}),
        ...(options?.isMock !== undefined ? { isMock: options.isMock } : {}),
      });
  }

  getClientConfig(): MapClientConfig {
    return this.registry.getClientConfig();
  }

  getActiveStack(): MapStack {
    return this.registry.selection.stack;
  }

  getCapabilities(): {
    stack: MapStack;
    provider: MappingProviderRegistry["selection"]["geospatialDataProvider"];
    capabilities: ProviderCapabilityMap;
  } {
    return {
      stack: this.registry.selection.stack,
      provider: this.registry.selection.geospatialDataProvider,
      capabilities: this.registry.getCapabilities(),
    };
  }

  private async getCachedOrFetch<T>(
    cacheKey: string,
    ttlSeconds: number,
    fetcher: () => Promise<T>
  ): Promise<T> {
    const existingFlight = this.inFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }

    const work = (async () => {
      if (redis.status === "ready") {
        try {
          const cached = await redis.get(cacheKey);
          if (cached) {
            return JSON.parse(cached) as T;
          }
        } catch {
          // Cache read failure must never block location operations
        }
      }

      const fresh = await fetcher();

      if (redis.status === "ready") {
        try {
          await redis.set(cacheKey, JSON.stringify(fresh), "EX", ttlSeconds);
        } catch {
          // Cache write failure must never block location operations
        }
      }

      return fresh;
    })();

    this.inFlight.set(cacheKey, work);
    try {
      return await work;
    } finally {
      this.inFlight.delete(cacheKey);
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

    const provider = this.registry.places.provider;
    const key = `chovia:loc:ac:${provider}:${hashKey(trimmed.toLowerCase())}`;
    return this.getCachedOrFetch(key, CACHE_TTL_SECONDS.autocomplete, () =>
      this.registry.places.autocompletePlaces(trimmed, sessionToken)
    );
  }

  async getPlaceDetails(placeId: string, sessionToken?: string): Promise<PlaceDetailsResult> {
    const cleanId = placeId.trim();
    if (!cleanId) {
      throw new BadRequestError("placeId is required");
    }

    const provider = this.registry.places.provider;
    const key = `chovia:loc:pd:${provider}:${hashKey(cleanId)}`;
    return this.getCachedOrFetch(key, CACHE_TTL_SECONDS.placeDetails, () =>
      this.registry.places.getPlaceDetails(cleanId, sessionToken)
    );
  }

  async reverseGeocode(latitude: number, longitude: number): Promise<GeocodeResult> {
    assertNigerianCoordinates({ latitude, longitude }, "reverse geocoding");
    const provider = this.registry.geocoding.provider;
    const key = `chovia:loc:rg:${provider}:${roundCoordForCache(latitude)}:${roundCoordForCache(longitude)}`;
    return this.getCachedOrFetch(key, CACHE_TTL_SECONDS.reverseGeocode, () =>
      this.registry.geocoding.reverseGeocode(latitude, longitude)
    );
  }

  async geocode(address: string): Promise<GeocodeResult> {
    const trimmed = address.trim();
    if (!trimmed) {
      throw new BadRequestError("Address cannot be empty for geocoding");
    }
    const provider = this.registry.geocoding.provider;
    const key = `chovia:loc:gc:${provider}:${hashKey(trimmed.toLowerCase())}`;
    return this.getCachedOrFetch(key, CACHE_TTL_SECONDS.geocode, () =>
      this.registry.geocoding.geocode(trimmed)
    );
  }

  async nearbySearch(params: NearbySearchParams): Promise<NearbySearchResponse> {
    assertNigerianCoordinates(
      { latitude: params.latitude, longitude: params.longitude },
      "nearby search"
    );
    const radiusMeters = Math.min(Math.max(params.radiusMeters ?? 3000, 100), 25_000);
    const limit = Math.min(Math.max(params.limit ?? 10, 1), 20);
    const provider = this.registry.nearbySearch.provider;
    const normalizedKeyword = params.keyword?.trim().toLowerCase() ?? "";
    const key = `chovia:loc:nb:${provider}:${roundCoordForCache(params.latitude, 3)}:${roundCoordForCache(params.longitude, 3)}:${radiusMeters}:${params.category ?? "all"}:${limit}:${hashKey(normalizedKeyword)}`;

    const places = await this.getCachedOrFetch<NearbyPlaceResult[]>(
      key,
      CACHE_TTL_SECONDS.nearbySearch,
      () =>
        this.registry.nearbySearch.nearbySearch({
          ...params,
          radiusMeters,
          limit,
        })
    );

    return {
      places,
      provider,
    };
  }

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    validateCoordinates(origin, "origin");
    validateCoordinates(destination, "destination");

    const provider = this.registry.routing.provider;
    const key = `chovia:loc:rt:${provider}:${roundCoordForCache(origin.latitude, 3)}:${roundCoordForCache(origin.longitude, 3)}:${roundCoordForCache(destination.latitude, 3)}:${roundCoordForCache(destination.longitude, 3)}`;
    return this.getCachedOrFetch(key, CACHE_TTL_SECONDS.route, () =>
      this.registry.routing.calculateRoute(origin, destination)
    );
  }

  /**
   * Validates that a persisted address + coordinate pair is strictly within Nigeria.
   * When a placeId is provided for the currently active places provider (and not in mock mode),
   * verifies that the coordinates match the resolved place within 1.5km.
   * Preserves historical placeIds from other providers without cross-provider lookup errors.
   */
  async validateLocationSelection(
    params: ValidateLocationSelectionInput
  ): Promise<ValidatedLocationSelection> {
    const trimmedAddress = params.address?.trim() ?? "";
    if (trimmedAddress.length < 3) {
      throw new BadRequestError("A valid Nigerian street address is required");
    }

    assertNigerianCoordinates(
      { latitude: params.latitude, longitude: params.longitude },
      "selected address"
    );

    const activePlacesProvider = this.registry.places.provider;
    const resolvedProvider = params.placeProvider ?? (params.placeId ? activePlacesProvider : null);

    if (
      params.placeId &&
      !this.isMock &&
      resolvedProvider === activePlacesProvider
    ) {
      const details = await this.getPlaceDetails(params.placeId);
      const driftKm = calculateHaversineDistanceKm(
        params.latitude,
        params.longitude,
        details.latitude,
        details.longitude
      );
      if (driftKm > 1.5) {
        throw new BadRequestError(
          "Selected address text and coordinates do not match the resolved place location."
        );
      }
      return {
        address: trimmedAddress,
        latitude: params.latitude,
        longitude: params.longitude,
        placeId: details.placeId,
        placeProvider: activePlacesProvider,
      };
    }

    return {
      address: trimmedAddress,
      latitude: params.latitude,
      longitude: params.longitude,
      placeId: params.placeId ?? null,
      placeProvider: params.placeId ? resolvedProvider : null,
    };
  }
}

export const locationService = new LocationService();
