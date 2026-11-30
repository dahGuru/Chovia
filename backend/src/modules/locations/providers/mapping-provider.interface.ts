import type {
  GeoBounds,
  GeoCoordinates,
  GeocodeResult,
  LocationCapabilityKey,
  MapClientConfig,
  MapRenderProvider,
  MapStack,
  MappingCapabilityProvider,
  NearbyPlaceCategory,
  NearbyPlaceResult,
  NearbySearchParams,
  NearbySearchResponse,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  ProviderCapabilityMap,
  ProviderCapabilityStatus,
  RouteCalculationResult,
} from "@chovia/types";

export type {
  GeoBounds,
  GeoCoordinates,
  GeocodeResult,
  LocationCapabilityKey,
  MapClientConfig,
  MapRenderProvider,
  MapStack,
  MappingCapabilityProvider,
  NearbyPlaceCategory,
  NearbyPlaceResult,
  NearbySearchParams,
  NearbySearchResponse,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  ProviderCapabilityMap,
  ProviderCapabilityStatus,
  RouteCalculationResult,
};

export interface GeocodingProvider {
  readonly provider: MappingCapabilityProvider;
  geocode(address: string): Promise<GeocodeResult>;
  reverseGeocode(latitude: number, longitude: number): Promise<GeocodeResult>;
}

export interface PlacesProvider {
  readonly provider: MappingCapabilityProvider;
  autocompletePlaces(input: string, sessionToken?: string): Promise<PlaceAutocompletePrediction[]>;
  getPlaceDetails(placeId: string, sessionToken?: string): Promise<PlaceDetailsResult>;
}

export interface NearbySearchProvider {
  readonly provider: MappingCapabilityProvider;
  nearbySearch(params: NearbySearchParams): Promise<NearbyPlaceResult[]>;
}

export interface CapabilityAwareProvider {
  getCapabilities(): ProviderCapabilityMap;
}

export interface RoutingProvider {
  readonly provider: MappingCapabilityProvider;
  calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult>;
}

export interface MapCapabilitySelection {
  stack: MapStack;
  geospatialDataProvider: MappingCapabilityProvider;
  mapRenderProvider: MapRenderProvider;
  geocodingProvider: MappingCapabilityProvider;
  placesProvider: MappingCapabilityProvider;
  routingProvider: MappingCapabilityProvider;
}

export interface MappingProviderRegistry {
  selection: MapCapabilitySelection;
  geocoding: GeocodingProvider;
  places: PlacesProvider;
  nearbySearch: NearbySearchProvider;
  routing: RoutingProvider;
  getClientConfig(): MapClientConfig;
  getCapabilities(): ProviderCapabilityMap;
}

export interface ValidateLocationSelectionInput {
  address: string;
  latitude: number;
  longitude: number;
  placeId?: string | null | undefined;
  placeProvider?: MappingCapabilityProvider | null | undefined;
}

export interface ValidatedLocationSelection {
  address: string;
  latitude: number;
  longitude: number;
  placeId: string | null;
  placeProvider: MappingCapabilityProvider | null;
}
