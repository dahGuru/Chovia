import { z } from "zod";
import { GEOSPATIAL_CONSTRAINTS } from "@chovia/validation";

export const mappingProviderEnum = z.enum(["GOOGLE", "GEOAPIFY", "OSM"]);
export const mapStackEnum = z.enum(["GOOGLE", "GEOAPIFY_MAPLIBRE", "OPENSTREETMAP"]);
export const mapRenderProviderEnum = z.enum(["GOOGLE", "MAPLIBRE", "OSM_TILE"]);

export const autocompletePlacesQuerySchema = z.object({
  input: z.string().trim().min(2, "Enter at least 2 characters").max(200),
  sessionToken: z.string().trim().min(1).max(128).optional(),
});

export type AutocompletePlacesQueryDto = z.infer<typeof autocompletePlacesQuerySchema>;

export const placeAutocompletePredictionSchema = z
  .object({
    placeId: z.string(),
    placeProvider: mappingProviderEnum.optional(),
    description: z.string(),
    mainText: z.string(),
    secondaryText: z.string(),
    category: z.string().nullable().optional(),
  })
  .strict();

export const autocompletePlacesResponseSchema = z
  .object({
    predictions: z.array(placeAutocompletePredictionSchema),
  })
  .strict();

export const placeDetailsQuerySchema = z.object({
  placeId: z.string().trim().min(1, "placeId is required").max(255),
  sessionToken: z.string().trim().min(1).max(128).optional(),
});

export const structuredAddressSchema = z
  .object({
    street: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    state: z.string().nullable().optional(),
    postalCode: z.string().nullable().optional(),
    countryCode: z.string(),
  })
  .strict();

export const geoBoundsSchema = z
  .object({
    northeast: z
      .object({
        latitude: z.number(),
        longitude: z.number(),
      })
      .strict(),
    southwest: z
      .object({
        latitude: z.number(),
        longitude: z.number(),
      })
      .strict(),
  })
  .strict();

export const placeDetailsResponseSchema = z
  .object({
    placeId: z.string(),
    placeProvider: mappingProviderEnum.optional(),
    name: z.string().nullable().optional(),
    formattedAddress: z.string(),
    latitude: z.number(),
    longitude: z.number(),
    countryCode: z.string(),
    structuredAddress: structuredAddressSchema.optional(),
    viewport: geoBoundsSchema.nullable().optional(),
  })
  .strict();

export const reverseGeocodeQuerySchema = z.object({
  latitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.latitude.max),
  longitude: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.longitude.max),
});

export const geocodeQuerySchema = z.object({
  address: z.string().trim().min(3, "Address is required").max(255),
});

export const geocodeResponseSchema = z
  .object({
    latitude: z.number(),
    longitude: z.number(),
    formattedAddress: z.string(),
    placeId: z.string().nullable().optional(),
    placeProvider: mappingProviderEnum.nullable().optional(),
    countryCode: z.string().optional(),
    structuredAddress: structuredAddressSchema.optional(),
  })
  .strict();

const coordinatePointSchema = z
  .object({
    latitude: z.number().min(GEOSPATIAL_CONSTRAINTS.latitude.min).max(GEOSPATIAL_CONSTRAINTS.latitude.max),
    longitude: z.number().min(GEOSPATIAL_CONSTRAINTS.longitude.min).max(GEOSPATIAL_CONSTRAINTS.longitude.max),
  })
  .strict();

export const calculateRouteRequestSchema = z
  .object({
    origin: coordinatePointSchema,
    destination: coordinatePointSchema,
  })
  .strict();

export const routeResponseSchema = z
  .object({
    distanceMeters: z.number().int().nonnegative(),
    distanceKm: z.number().nonnegative(),
    durationSeconds: z.number().int().nonnegative(),
    durationMinutes: z.number().int().nonnegative(),
    geometry: z
      .object({
        type: z.literal("LineString"),
        coordinates: z.array(z.tuple([z.number(), z.number()])),
      })
      .nullable()
      .optional(),
    distanceSource: z.string(),
    provider: mappingProviderEnum,
  })
  .strict();

export const mapClientConfigResponseSchema = z
  .object({
    stack: mapStackEnum,
    renderProvider: mapRenderProviderEnum,
    tileUrlTemplate: z.string().nullable(),
    styleUrl: z.string().nullable(),
    googleMapsApiKey: z.string().nullable(),
    attribution: z.string(),
    nigeriaBounds: z
      .object({
        minLat: z.number(),
        maxLat: z.number(),
        minLng: z.number(),
        maxLng: z.number(),
      })
      .strict(),
    defaultCenter: coordinatePointSchema,
  })
  .strict();

export const nearbyPlaceCategoryEnum = z.enum([
  "restaurant",
  "supermarket",
  "pharmacy",
  "hospital",
  "fuel",
  "shopping_mall",
  "landmark",
]);

export const nearbySearchQuerySchema = z.object({
  lat: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.latitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.latitude.max),
  lon: z.coerce
    .number()
    .min(GEOSPATIAL_CONSTRAINTS.longitude.min)
    .max(GEOSPATIAL_CONSTRAINTS.longitude.max),
  radius: z.coerce.number().int().min(100).max(25_000).default(3000),
  category: nearbyPlaceCategoryEnum.optional(),
  keyword: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

export type NearbySearchQueryDto = z.infer<typeof nearbySearchQuerySchema>;

export const nearbyPlaceSchema = z
  .object({
    placeId: z.string(),
    placeProvider: mappingProviderEnum,
    name: z.string(),
    formattedAddress: z.string(),
    latitude: z.number(),
    longitude: z.number(),
    category: z.string().nullable().optional(),
    distanceMeters: z.number().int().nonnegative().nullable().optional(),
    countryCode: z.string(),
    structuredAddress: structuredAddressSchema.optional(),
  })
  .strict();

export const nearbySearchResponseSchema = z
  .object({
    places: z.array(nearbyPlaceSchema),
    provider: mappingProviderEnum,
  })
  .strict();

export const providerCapabilityStatusEnum = z.enum([
  "SUPPORTED",
  "UNSUPPORTED",
  "NOT_CONFIGURED",
  "TEMPORARILY_UNAVAILABLE",
]);

export const providerCapabilitiesResponseSchema = z
  .object({
    stack: mapStackEnum,
    provider: mappingProviderEnum,
    capabilities: z
      .object({
        autocomplete: providerCapabilityStatusEnum,
        placeDetails: providerCapabilityStatusEnum,
        geocode: providerCapabilityStatusEnum,
        reverseGeocode: providerCapabilityStatusEnum,
        nearbySearch: providerCapabilityStatusEnum,
        routing: providerCapabilityStatusEnum,
      })
      .strict(),
  })
  .strict();
