"use client";

import { useEffect, useRef, useState } from "react";
import type {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  StyleSpecification,
} from "maplibre-gl";
import type {
  GeoCoordinates,
  GeoJsonLineString,
  MapClientConfig,
  MapMarker,
} from "@chovia/types";

const MARKER_COLORS: Record<NonNullable<MapMarker["kind"]>, string> = {
  restaurant: "#235347",
  rider: "#D4AF37",
  customer: "#0D2621",
  pin: "#235347",
};

export interface MapLibreWebMapRendererProps {
  config: MapClientConfig;
  center: GeoCoordinates;
  zoom: number;
  markers: MapMarker[];
  selectedCoordinate?: GeoCoordinates | null;
  routeGeometry?: GeoJsonLineString | null;
  onSelectCoordinates?: ((coords: GeoCoordinates) => void) | undefined;
  interactive: boolean;
  ariaLabel: string;
  onRendererError?: (message: string | null) => void;
}

export function MapLibreWebMapRenderer({
  config,
  center,
  zoom,
  markers,
  selectedCoordinate,
  routeGeometry,
  onSelectCoordinates,
  interactive,
  ariaLabel,
  onRendererError,
}: MapLibreWebMapRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRefs = useRef<MapLibreMarker[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const hasTileOrStyle = Boolean(config.styleUrl || config.tileUrlTemplate);

  useEffect(() => {
    if (!hasTileOrStyle || !containerRef.current) {
      if (!hasTileOrStyle) {
        onRendererError?.(
          `Map tile/style URL is not configured for ${config.stack}. Set ${
            config.stack === "GEOAPIFY_MAPLIBRE" ? "GEOAPIFY_BROWSER_API_KEY" : "OSM_TILE_URL"
          }.`
        );
      }
      return;
    }

    let cancelled = false;
    let instance: MapLibreMap | null = null;
    onRendererError?.(null);

    void (async () => {
      try {
        const maplibre = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        const styleSpec: string | StyleSpecification = config.styleUrl
          ? config.styleUrl
          : {
              version: 8,
              sources: {
                "chovia-raster": {
                  type: "raster",
                  tiles: [config.tileUrlTemplate!],
                  tileSize: 256,
                  attribution: config.attribution,
                },
              },
              layers: [
                {
                  id: "chovia-raster-layer",
                  type: "raster",
                  source: "chovia-raster",
                  minzoom: 0,
                  maxzoom: 19,
                },
              ],
            };

        const created = new maplibre.Map({
          container: containerRef.current,
          style: styleSpec,
          center: [center.longitude, center.latitude],
          zoom,
          interactive,
          attributionControl: false,
        });
        instance = created;

        if (interactive) {
          created.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        }

        if (onSelectCoordinates && interactive) {
          created.on("click", (ev) => {
            onSelectCoordinates({
              latitude: Number(ev.lngLat.lat.toFixed(6)),
              longitude: Number(ev.lngLat.lng.toFixed(6)),
            });
          });
        }

        created.on("error", (ev: { error?: { message?: string } }) => {
          const detail = ev?.error?.message;
          onRendererError?.(
            detail
              ? `Map tiles failed to load: ${detail}`
              : "Map tiles failed to load. Check tile URL or browser key configuration."
          );
        });

        mapRef.current = created;
        setMapReady(true);
      } catch (err) {
        if (!cancelled) {
          onRendererError?.(
            err instanceof Error ? err.message : "Failed to initialize MapLibre GL renderer."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const m of markerRefs.current) m.remove();
      markerRefs.current = [];
      instance?.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [hasTileOrStyle, config.styleUrl, config.tileUrlTemplate, interactive]);

  // ResizeObserver for web container resizing
  useEffect(() => {
    const el = containerRef.current;
    const map = mapRef.current;
    if (!el || !map || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      map.resize();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [mapReady]);

  // Sync camera center
  useEffect(() => {
    mapRef.current?.easeTo({ center: [center.longitude, center.latitude], duration: 350 });
  }, [center.latitude, center.longitude]);

  // Sync markers
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    let active = true;
    void (async () => {
      const maplibre = await import("maplibre-gl");
      if (!active || !mapRef.current) return;

      for (const m of markerRefs.current) m.remove();
      markerRefs.current = [];

      const allMarkers: MapMarker[] = [...markers];
      if (selectedCoordinate) {
        allMarkers.push({
          id: "__selected__",
          latitude: selectedCoordinate.latitude,
          longitude: selectedCoordinate.longitude,
          title: "Selected Location",
          kind: "pin",
        });
      }

      for (const item of allMarkers) {
        const el = document.createElement("div");
        el.style.width = "22px";
        el.style.height = "22px";
        el.style.borderRadius = "9999px";
        el.style.border = "2px solid #FFFFFF";
        el.style.backgroundColor = MARKER_COLORS[item.kind ?? "pin"];
        el.style.boxShadow = "0 2px 6px rgba(0,0,0,0.28)";
        el.title = item.title ?? "";

        const marker = new maplibre.Marker({ element: el })
          .setLngLat([item.longitude, item.latitude])
          .addTo(mapRef.current);

        if (item.title || item.subtitle) {
          const popupText = [item.title, item.subtitle].filter(Boolean).join(" — ");
          marker.setPopup(new maplibre.Popup({ offset: 18 }).setText(popupText));
        }

        markerRefs.current.push(marker);
      }
    })();

    return () => {
      active = false;
    };
  }, [mapReady, markers, selectedCoordinate]);

  // Sync GeoJSON LineString route layer ([longitude, latitude] order)
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;

    const applyRoute = () => {
      const sourceId = "chovia-route-source";
      const layerId = "chovia-route-layer";

      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);

      if (!routeGeometry || routeGeometry.coordinates.length < 2) return;

      map.addSource(sourceId, {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: routeGeometry,
        },
      });

      map.addLayer({
        id: layerId,
        type: "line",
        source: sourceId,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#235347", "line-width": 4 },
      });
    };

    if (map.isStyleLoaded()) {
      applyRoute();
    } else {
      map.once("load", applyRoute);
    }
  }, [mapReady, routeGeometry]);

  if (!hasTileOrStyle) {
    return (
      <div
        aria-label={ariaLabel}
        className="flex h-full w-full flex-col items-center justify-center bg-amber-50 p-4 text-center"
      >
        <p className="text-xs font-semibold text-amber-900">
          Map Tile / Style URL Not Configured ({config.stack})
        </p>
        <p className="mt-1 max-w-sm text-[11px] text-amber-800">
          Configure{" "}
          <code className="font-mono">
            {config.stack === "GEOAPIFY_MAPLIBRE" ? "GEOAPIFY_BROWSER_API_KEY" : "OSM_TILE_URL"}
          </code>{" "}
          in the backend environment to render MapLibre tiles.
        </p>
      </div>
    );
  }

  return <div ref={containerRef} aria-label={ariaLabel} className="h-full w-full" />;
}
