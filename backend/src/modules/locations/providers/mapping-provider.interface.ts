import type {
  GeoCoordinates,
  GeocodeResult,
  MapClientConfig,
  MapRenderProvider,
  MapStack,
  MappingCapabilityProvider,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  RouteCalculationResult,
} from "@chovia/types";

export type {
  GeoCoordinates,
  GeocodeResult,
  MapClientConfig,
  MapRenderProvider,
  MapStack,
  MappingCapabilityProvider,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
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
  routing: RoutingProvider;
  getClientConfig(): MapClientConfig;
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
