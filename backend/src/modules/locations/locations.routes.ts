import type { FastifyPluginAsync } from "fastify";
import { locationService } from "./location.service.js";
import { assertNigerianCoordinates } from "./nigeria-bounds.js";
import {
  autocompletePlacesQuerySchema,
  autocompletePlacesResponseSchema,
  calculateRouteRequestSchema,
  geocodeQuerySchema,
  geocodeResponseSchema,
  mapClientConfigResponseSchema,
  nearbySearchQuerySchema,
  nearbySearchResponseSchema,
  placeDetailsQuerySchema,
  placeDetailsResponseSchema,
  providerCapabilitiesResponseSchema,
  reverseGeocodeQuerySchema,
  routeResponseSchema,
} from "./dto/location.dto.js";

export const locationsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    "/config",
    {
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
      schema: {
        description: "Get public client map rendering configuration for the active MAP_STACK",
        tags: ["Locations"],
        response: {
          200: mapClientConfigResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      return reply.status(200).send(locationService.getClientConfig());
    }
  );

  fastify.get(
    "/capabilities",
    {
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
      schema: {
        description: "Get normalized provider capability status for the active MAP_STACK",
        tags: ["Locations"],
        response: {
          200: providerCapabilitiesResponseSchema,
        },
      },
    },
    async (_request, reply) => {
      return reply.status(200).send(locationService.getCapabilities());
    }
  );

  fastify.get(
    "/autocomplete",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description: "Search Nigerian addresses using the active places provider (Nigeria-restricted)",
        tags: ["Locations"],
        querystring: autocompletePlacesQuerySchema,
        response: {
          200: autocompletePlacesResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = autocompletePlacesQuerySchema.parse(request.query);
      const predictions = await locationService.autocompletePlaces(
        query.input,
        query.sessionToken
      );
      return reply.status(200).send({ predictions });
    }
  );

  fastify.get(
    "/place-details",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description: "Resolve Place Details with server-side Nigeria (NG) enforcement",
        tags: ["Locations"],
        querystring: placeDetailsQuerySchema,
        response: {
          200: placeDetailsResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = placeDetailsQuerySchema.parse(request.query);
      const details = await locationService.getPlaceDetails(query.placeId, query.sessionToken);
      return reply.status(200).send(details);
    }
  );

  fastify.get(
    "/reverse-geocode",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description: "Reverse-geocode Nigerian GPS coordinates into a formatted street address",
        tags: ["Locations"],
        querystring: reverseGeocodeQuerySchema,
        response: {
          200: geocodeResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = reverseGeocodeQuerySchema.parse(request.query);
      const result = await locationService.reverseGeocode(query.latitude, query.longitude);
      return reply.status(200).send(result);
    }
  );

  fastify.get(
    "/geocode",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description: "Geocode a Nigerian address string into coordinates",
        tags: ["Locations"],
        querystring: geocodeQuerySchema,
        response: {
          200: geocodeResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = geocodeQuerySchema.parse(request.query);
      const result = await locationService.geocode(query.address);
      return reply.status(200).send(result);
    }
  );

  fastify.get(
    "/nearby",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description:
          "Search real-world nearby places around Nigerian coordinates using the active geospatial provider (independent of CHOVIA restaurant discovery)",
        tags: ["Locations"],
        querystring: nearbySearchQuerySchema,
        response: {
          200: nearbySearchResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const query = nearbySearchQuerySchema.parse(request.query);
      assertNigerianCoordinates(
        { latitude: query.lat, longitude: query.lon },
        "nearby search"
      );
      const result = await locationService.nearbySearch({
        latitude: query.lat,
        longitude: query.lon,
        radiusMeters: query.radius,
        ...(query.category !== undefined ? { category: query.category } : {}),
        ...(query.keyword !== undefined ? { keyword: query.keyword } : {}),
        limit: query.limit,
      });
      return reply.status(200).send(result);
    }
  );

  fastify.post(
    "/route",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: {
        description: "Calculate driving/motorcycle route between two Nigerian coordinates",
        tags: ["Locations"],
        body: calculateRouteRequestSchema,
        response: {
          200: routeResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const body = calculateRouteRequestSchema.parse(request.body);
      assertNigerianCoordinates(body.origin, "route origin");
      assertNigerianCoordinates(body.destination, "route destination");
      const route = await locationService.calculateRoute(body.origin, body.destination);
      return reply.status(200).send(route);
    }
  );
};
