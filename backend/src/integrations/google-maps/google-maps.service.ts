export {
  NIGERIA_BOUNDS,
  assertNigerianCoordinates,
  isWithinNigeriaBounds,
} from "../../modules/locations/nigeria-bounds.js";
export { GoogleMapsAdapter as GoogleMapsService } from "../../modules/locations/providers/google-maps.adapter.js";
export { locationService as googleMapsService } from "../../modules/locations/location.service.js";
export type {
  GeoCoordinates as Coordinates,
  GeocodeResult,
  PlaceAutocompletePrediction,
  PlaceDetailsResult,
  RouteCalculationResult as RouteMatrixResult,
} from "../../modules/locations/providers/mapping-provider.interface.js";
