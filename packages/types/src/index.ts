/**
 * Shared, framework-agnostic TypeScript primitives.
 *
 * API request/response DTOs remain owned by the backend contract layer.
 * Prisma-generated types must never be exported from this package.
 */
export type JsonPrimitive = string | number | boolean | null;

export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

// ============================================================================
// Provider-Agnostic Mapping & Geospatial Contracts
// ============================================================================

export type MapStack = "GOOGLE" | "GEOAPIFY_MAPLIBRE" | "OPENSTREETMAP";

export type MappingCapabilityProvider = "GOOGLE" | "GEOAPIFY" | "OSM";

export type MapRenderProvider = "GOOGLE" | "MAPLIBRE" | "OSM_TILE";

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
}

export interface GeoJsonLineString {
  type: "LineString";
  coordinates: Array<[number, number]>; // [longitude, latitude]
}

export interface StructuredAddress {
  street?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  countryCode: string;
}

export interface GeoBounds {
  northeast: GeoCoordinates;
  southwest: GeoCoordinates;
}

export interface PlaceAutocompletePrediction {
  placeId: string;
  placeProvider?: MappingCapabilityProvider;
  description: string;
  mainText: string;
  secondaryText: string;
  category?: string | null;
}

export interface PlaceDetailsResult {
  placeId: string;
  placeProvider?: MappingCapabilityProvider;
  name?: string | null;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  countryCode: string;
  structuredAddress?: StructuredAddress;
  viewport?: GeoBounds | null;
}

export type NearbyPlaceCategory =
  | "restaurant"
  | "supermarket"
  | "pharmacy"
  | "hospital"
  | "fuel"
  | "shopping_mall"
  | "landmark";

export interface NearbySearchParams {
  latitude: number;
  longitude: number;
  radiusMeters?: number;
  category?: NearbyPlaceCategory;
  keyword?: string;
  limit?: number;
}

export interface NearbyPlaceResult {
  placeId: string;
  placeProvider: MappingCapabilityProvider;
  name: string;
  formattedAddress: string;
  latitude: number;
  longitude: number;
  category?: string | null;
  distanceMeters?: number | null;
  countryCode: string;
  structuredAddress?: StructuredAddress;
}

export interface NearbySearchResponse {
  places: NearbyPlaceResult[];
  provider: MappingCapabilityProvider;
}

export type ProviderCapabilityStatus =
  | "SUPPORTED"
  | "UNSUPPORTED"
  | "NOT_CONFIGURED"
  | "TEMPORARILY_UNAVAILABLE";

export type LocationCapabilityKey =
  | "autocomplete"
  | "placeDetails"
  | "geocode"
  | "reverseGeocode"
  | "nearbySearch"
  | "routing";

export type ProviderCapabilityMap = Record<LocationCapabilityKey, ProviderCapabilityStatus>;

export interface GeocodeResult {
  latitude: number;
  longitude: number;
  formattedAddress: string;
  placeId?: string | null;
  placeProvider?: MappingCapabilityProvider | null;
  countryCode?: string;
  structuredAddress?: StructuredAddress;
}

export interface RouteCalculationResult {
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  geometry?: GeoJsonLineString | null;
  distanceSource: string;
  provider: MappingCapabilityProvider;
}

export interface MapMarker {
  id: string;
  latitude: number;
  longitude: number;
  title?: string;
  subtitle?: string;
  kind?: "customer" | "restaurant" | "rider" | "pin";
}

export interface MapClientConfig {
  stack: MapStack;
  renderProvider: MapRenderProvider;
  tileUrlTemplate: string | null;
  styleUrl: string | null;
  googleMapsApiKey: string | null;
  attribution: string;
  nigeriaBounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
  defaultCenter: GeoCoordinates;
}
