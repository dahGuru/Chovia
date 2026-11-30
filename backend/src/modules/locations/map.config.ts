import type { MapClientConfig, MapStack } from "@chovia/types";
import { env } from "../../config/env.js";
import { NIGERIA_BOUNDS, NIGERIA_DEFAULT_CENTER } from "./nigeria-bounds.js";
import { GeoapifyAdapter } from "./providers/geoapify.adapter.js";
import { GoogleMapsAdapter } from "./providers/google-maps.adapter.js";
import type {
  MapCapabilitySelection,
  MappingProviderRegistry,
} from "./providers/mapping-provider.interface.js";
import { OsmAdapter } from "./providers/osm.adapter.js";

export function resolveMapCapabilities(stack: MapStack): MapCapabilitySelection {
  switch (stack) {
    case "GOOGLE":
      return {
        stack: "GOOGLE",
        geospatialDataProvider: "GOOGLE",
        mapRenderProvider: "GOOGLE",
        geocodingProvider: "GOOGLE",
        placesProvider: "GOOGLE",
        routingProvider: "GOOGLE",
      };
    case "GEOAPIFY_MAPLIBRE":
      return {
        stack: "GEOAPIFY_MAPLIBRE",
        geospatialDataProvider: "GEOAPIFY",
        mapRenderProvider: "MAPLIBRE",
        geocodingProvider: "GEOAPIFY",
        placesProvider: "GEOAPIFY",
        routingProvider: "GEOAPIFY",
      };
    case "OPENSTREETMAP":
      return {
        stack: "OPENSTREETMAP",
        geospatialDataProvider: "OSM",
        mapRenderProvider: "OSM_TILE",
        geocodingProvider: "OSM",
        placesProvider: "OSM",
        routingProvider: "OSM",
      };
    default: {
      const exhaustive: never = stack;
      throw new Error(`Unsupported MAP_STACK configuration: ${String(exhaustive)}`);
    }
  }
}

export function buildMapClientConfig(
  stack: MapStack,
  overrides?: {
    geoapifyBrowserKey?: string;
    geoapifyStyle?: string;
    googleBrowserKey?: string;
    osmTileUrl?: string;
  }
): MapClientConfig {
  const selection = resolveMapCapabilities(stack);

  if (stack === "GEOAPIFY_MAPLIBRE") {
    const publicKey = overrides?.geoapifyBrowserKey ?? (env.GEOAPIFY_BROWSER_API_KEY || "");
    const styleName = overrides?.geoapifyStyle ?? env.GEOAPIFY_MAP_STYLE;
    return {
      stack,
      renderProvider: selection.mapRenderProvider,
      tileUrlTemplate: publicKey
        ? `https://maps.geoapify.com/v1/tile/${encodeURIComponent(styleName)}/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(publicKey)}`
        : null,
      styleUrl: publicKey
        ? `https://maps.geoapify.com/v1/styles/${encodeURIComponent(styleName)}/style.json?apiKey=${encodeURIComponent(publicKey)}`
        : null,
      googleMapsApiKey: null,
      attribution: "© Geoapify • © OpenStreetMap contributors",
      nigeriaBounds: { ...NIGERIA_BOUNDS },
      defaultCenter: NIGERIA_DEFAULT_CENTER,
    };
  }

  if (stack === "OPENSTREETMAP") {
    const tileUrl = overrides?.osmTileUrl ?? (env.OSM_TILE_URL || "");
    return {
      stack,
      renderProvider: selection.mapRenderProvider,
      tileUrlTemplate: tileUrl || null,
      styleUrl: null,
      googleMapsApiKey: null,
      attribution: "© OpenStreetMap contributors",
      nigeriaBounds: { ...NIGERIA_BOUNDS },
      defaultCenter: NIGERIA_DEFAULT_CENTER,
    };
  }

  const googleBrowserKey = overrides?.googleBrowserKey ?? (env.GOOGLE_MAPS_BROWSER_API_KEY || "");
  return {
    stack: "GOOGLE",
    renderProvider: selection.mapRenderProvider,
    tileUrlTemplate: null,
    styleUrl: null,
    googleMapsApiKey: googleBrowserKey || null,
    attribution: "© Google Maps",
    nigeriaBounds: { ...NIGERIA_BOUNDS },
    defaultCenter: NIGERIA_DEFAULT_CENTER,
  };
}

export function createMappingProviderRegistry(options?: {
  stack?: MapStack;
  isMock?: boolean;
}): MappingProviderRegistry {
  const stack = options?.stack ?? env.MAP_STACK;
  const selection = resolveMapCapabilities(stack);

  const adapterOptions = options?.isMock !== undefined ? { isMock: options.isMock } : undefined;
  const buildAdapter = (provider: "GOOGLE" | "GEOAPIFY" | "OSM") => {
    switch (provider) {
      case "GOOGLE":
        return new GoogleMapsAdapter(adapterOptions);
      case "GEOAPIFY":
        return new GeoapifyAdapter(adapterOptions);
      case "OSM":
        return new OsmAdapter(adapterOptions);
    }
  };

  const primaryAdapter = buildAdapter(selection.geospatialDataProvider);

  return {
    selection,
    geocoding: primaryAdapter,
    places: primaryAdapter,
    nearbySearch: primaryAdapter,
    routing: primaryAdapter,
    getClientConfig: () => buildMapClientConfig(stack),
    getCapabilities: () => primaryAdapter.getCapabilities(),
  };
}
