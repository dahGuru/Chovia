import { NIGERIA_BOUNDS, isWithinNigeriaBounds } from "@chovia/validation";
import type {
  GeoCoordinates,
  MappingCapabilityProvider,
  NearbyPlaceCategory,
  NearbyPlaceResult,
  NearbySearchParams,
  RouteCalculationResult,
} from "@chovia/types";
import { BadRequestError } from "../../common/errors/api-error.js";
import { env } from "../../config/env.js";
import { calculateHaversineDistanceKm } from "../../utils/geo.js";

export { NIGERIA_BOUNDS, isWithinNigeriaBounds };

export const NIGERIA_DEFAULT_CENTER: GeoCoordinates = {
  latitude: 6.5244,
  longitude: 3.3792,
};

export interface MockNigerianPlace {
  placeIdByProvider: Record<MappingCapabilityProvider, string>;
  mainText: string;
  secondaryText: string;
  formattedAddress: string;
  street: string;
  city: string;
  state: string;
  latitude: number;
  longitude: number;
}

export const MOCK_NIGERIAN_PLACES: MockNigerianPlace[] = [
  {
    placeIdByProvider: {
      GOOGLE: "ChIJwYCC5iqLOxAR_mock_vi_lagos",
      GEOAPIFY: "geoapify_mock_vi_lagos",
      OSM: "osm_node_mock_vi_lagos",
    },
    mainText: "Adeola Odeku Street",
    secondaryText: "Victoria Island, Lagos, Nigeria",
    formattedAddress: "Adeola Odeku Street, Victoria Island, Lagos, Nigeria",
    street: "Adeola Odeku Street",
    city: "Lagos",
    state: "Lagos",
    latitude: 6.4281,
    longitude: 3.4219,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJwYCC5iqLOxAR_mock_ikeja_lagos",
      GEOAPIFY: "geoapify_mock_ikeja_lagos",
      OSM: "osm_node_mock_ikeja_lagos",
    },
    mainText: "Allen Avenue",
    secondaryText: "Ikeja, Lagos, Nigeria",
    formattedAddress: "Allen Avenue, Ikeja, Lagos, Nigeria",
    street: "Allen Avenue",
    city: "Ikeja",
    state: "Lagos",
    latitude: 6.6018,
    longitude: 3.3515,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJwYCC5iqLOxAR_mock_ekpoma_edo",
      GEOAPIFY: "geoapify_mock_ekpoma_edo",
      OSM: "osm_node_mock_ekpoma_edo",
    },
    mainText: "14 Market Road",
    secondaryText: "Ekpoma, Edo State, Nigeria",
    formattedAddress: "14 Market Road, Ekpoma, Edo State, Nigeria",
    street: "14 Market Road",
    city: "Ekpoma",
    state: "Edo",
    latitude: 6.7429,
    longitude: 6.1356,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJwYCC5iqLOxAR_mock_benin_edo",
      GEOAPIFY: "geoapify_mock_benin_edo",
      OSM: "osm_node_mock_benin_edo",
    },
    mainText: "Ring Road",
    secondaryText: "Benin City, Edo State, Nigeria",
    formattedAddress: "Ring Road, Benin City, Edo State, Nigeria",
    street: "Ring Road",
    city: "Benin City",
    state: "Edo",
    latitude: 6.335,
    longitude: 5.6037,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJwYCC5iqLOxAR_mock_wuse_abuja",
      GEOAPIFY: "geoapify_mock_wuse_abuja",
      OSM: "osm_node_mock_wuse_abuja",
    },
    mainText: "Aminu Kano Crescent",
    secondaryText: "Wuse II, Abuja, FCT, Nigeria",
    formattedAddress: "Aminu Kano Crescent, Wuse II, Abuja, Nigeria",
    street: "Aminu Kano Crescent",
    city: "Abuja",
    state: "FCT",
    latitude: 9.0765,
    longitude: 7.4682,
  },
];

export function validateCoordinates(coords: GeoCoordinates, label: string): void {
  if (
    typeof coords.latitude !== "number" ||
    Number.isNaN(coords.latitude) ||
    coords.latitude < -90 ||
    coords.latitude > 90
  ) {
    throw new BadRequestError(`Invalid latitude for ${label}: ${coords.latitude}`);
  }
  if (
    typeof coords.longitude !== "number" ||
    Number.isNaN(coords.longitude) ||
    coords.longitude < -180 ||
    coords.longitude > 180
  ) {
    throw new BadRequestError(`Invalid longitude for ${label}: ${coords.longitude}`);
  }
}

export function assertNigerianCoordinates(coords: GeoCoordinates, label = "location"): void {
  validateCoordinates(coords, label);
  if (!isWithinNigeriaBounds(coords.latitude, coords.longitude)) {
    throw new BadRequestError(
      `Location for ${label} (${coords.latitude}, ${coords.longitude}) is outside Nigeria. CHOVIA currently operates exclusively in Nigeria.`
    );
  }
}

export function assertNigeriaCountryCode(
  countryCode: string | null | undefined,
  context: string
): void {
  const normalized = countryCode?.trim().toUpperCase();
  if (normalized !== "NG") {
    throw new BadRequestError(
      `${context} resolved outside Nigeria (${normalized ?? "unknown"}). Only Nigerian locations are supported.`
    );
  }
}

export function buildHaversineFallbackRoute(
  origin: GeoCoordinates,
  destination: GeoCoordinates,
  provider: MappingCapabilityProvider
): RouteCalculationResult {
  if (env.NODE_ENV === "production") {
    throw new Error("Mock/Haversine routing fallback is strictly forbidden in production.");
  }
  const distanceKm = calculateHaversineDistanceKm(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude
  );
  const distanceMeters = Math.max(100, Math.round(distanceKm * 1000));
  const durationMinutes = Math.max(5, Math.round(distanceKm * 2.4 + 5));
  const durationSeconds = durationMinutes * 60;

  return {
    distanceMeters,
    distanceKm,
    durationSeconds,
    durationMinutes,
    geometry: {
      type: "LineString",
      coordinates: [
        [origin.longitude, origin.latitude],
        [destination.longitude, destination.latitude],
      ],
    },
    distanceSource: "HAVERSINE_APPROXIMATION",
    provider,
  };
}

interface MockNearbyPlaceSeed {
  placeIdByProvider: Record<MappingCapabilityProvider, string>;
  name: string;
  formattedAddress: string;
  category: NearbyPlaceCategory;
  latitude: number;
  longitude: number;
}

const MOCK_NEARBY_PLACES: MockNearbyPlaceSeed[] = [
  {
    placeIdByProvider: {
      GOOGLE: "ChIJ_mock_nearby_nok_vi",
      GEOAPIFY: "geoapify_mock_nearby_nok_vi",
      OSM: "osm:N100001",
    },
    name: "NOK by Alara",
    formattedAddress: "12A Akin Adesola Street, Victoria Island, Lagos, Nigeria",
    category: "restaurant",
    latitude: 6.4292,
    longitude: 3.4231,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJ_mock_nearby_spar_vi",
      GEOAPIFY: "geoapify_mock_nearby_spar_vi",
      OSM: "osm:N100002",
    },
    name: "SPAR Market Victoria Island",
    formattedAddress: "Adeola Odeku Street, Victoria Island, Lagos, Nigeria",
    category: "supermarket",
    latitude: 6.4275,
    longitude: 3.4205,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJ_mock_nearby_medplus_vi",
      GEOAPIFY: "geoapify_mock_nearby_medplus_vi",
      OSM: "osm:N100003",
    },
    name: "Medplus Pharmacy Victoria Island",
    formattedAddress: "Ahmadu Bello Way, Victoria Island, Lagos, Nigeria",
    category: "pharmacy",
    latitude: 6.4301,
    longitude: 3.4188,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJ_mock_nearby_reddington_vi",
      GEOAPIFY: "geoapify_mock_nearby_reddington_vi",
      OSM: "osm:N100004",
    },
    name: "Reddington Hospital",
    formattedAddress: "12 Idowu Martins Street, Victoria Island, Lagos, Nigeria",
    category: "hospital",
    latitude: 6.4314,
    longitude: 3.4248,
  },
  {
    placeIdByProvider: {
      GOOGLE: "ChIJ_mock_nearby_total_ikeja",
      GEOAPIFY: "geoapify_mock_nearby_total_ikeja",
      OSM: "osm:N100005",
    },
    name: "TotalEnergies Allen Avenue",
    formattedAddress: "Allen Avenue, Ikeja, Lagos, Nigeria",
    category: "fuel",
    latitude: 6.6022,
    longitude: 3.3521,
  },
];

export function buildMockNearbyResults(
  params: NearbySearchParams,
  provider: MappingCapabilityProvider
): NearbyPlaceResult[] {
  const radius = params.radiusMeters ?? 3000;
  const limit = params.limit ?? 10;
  const keyword = params.keyword?.trim().toLowerCase();

  return MOCK_NEARBY_PLACES.map((seed) => {
    const distanceMeters = Math.round(
      calculateHaversineDistanceKm(
        params.latitude,
        params.longitude,
        seed.latitude,
        seed.longitude
      ) * 1000
    );
    return { seed, distanceMeters };
  })
    .filter(({ seed, distanceMeters }) => {
      if (distanceMeters > radius) return false;
      if (params.category && seed.category !== params.category) return false;
      if (
        keyword &&
        !seed.name.toLowerCase().includes(keyword) &&
        !seed.formattedAddress.toLowerCase().includes(keyword)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit)
    .map(({ seed, distanceMeters }) => ({
      placeId: seed.placeIdByProvider[provider],
      placeProvider: provider,
      name: seed.name,
      formattedAddress: seed.formattedAddress,
      latitude: seed.latitude,
      longitude: seed.longitude,
      category: seed.category,
      distanceMeters,
      countryCode: "NG",
    }));
}
