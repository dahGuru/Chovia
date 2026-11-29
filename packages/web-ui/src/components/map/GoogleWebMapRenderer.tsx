"use client";

import { useEffect, useRef, useState } from "react";
import type {
  GeoCoordinates,
  GeoJsonLineString,
  MapClientConfig,
  MapMarker,
} from "@chovia/types";

interface GoogleMapsApi {
  Map: new (
    el: HTMLElement,
    opts: Record<string, unknown>
  ) => {
    setCenter: (pos: { lat: number; lng: number }) => void;
    panTo: (pos: { lat: number; lng: number }) => void;
    addListener: (event: string, cb: (ev: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
  };
  Marker: new (opts: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
    addListener: (event: string, cb: () => void) => void;
  };
  Polyline: new (opts: Record<string, unknown>) => {
    setMap: (map: unknown) => void;
  };
  InfoWindow: new (opts: { content: string }) => {
    open: (opts: { anchor: unknown; map: unknown }) => void;
  };
  SymbolPath: { CIRCLE: unknown };
  event: {
    trigger: (target: unknown, eventName: string) => void;
  };
}

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsApi;
    };
  }
}

const googleScriptPromises = new Map<string, Promise<GoogleMapsApi>>();

function loadGoogleMapsScript(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Maps JS API requires a browser environment."));
  }
  if (window.google?.maps) {
    return Promise.resolve(window.google.maps);
  }

  const existing = googleScriptPromises.get(apiKey);
  if (existing) {
    return existing;
  }

  const promise = new Promise<GoogleMapsApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;

    const timer = window.setTimeout(() => {
      googleScriptPromises.delete(apiKey);
      reject(new Error("Timed out loading Google Maps JavaScript API."));
    }, 12_000);

    script.onload = () => {
      window.clearTimeout(timer);
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        googleScriptPromises.delete(apiKey);
        reject(new Error("Google Maps script loaded without window.google.maps."));
      }
    };

    script.onerror = () => {
      window.clearTimeout(timer);
      googleScriptPromises.delete(apiKey);
      reject(new Error("Failed to load Google Maps JavaScript API. Check browser key restrictions and billing."));
    };

    document.head.appendChild(script);
  });

  googleScriptPromises.set(apiKey, promise);
  return promise;
}

const MARKER_COLORS: Record<NonNullable<MapMarker["kind"]>, string> = {
  restaurant: "#235347",
  rider: "#D4AF37",
  customer: "#0D2621",
  pin: "#235347",
};

export interface GoogleWebMapRendererProps {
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

export function GoogleWebMapRenderer({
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
}: GoogleWebMapRendererProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<InstanceType<GoogleMapsApi["Map"]> | null>(null);
  const markerInstancesRef = useRef<Array<InstanceType<GoogleMapsApi["Marker"]>>>([]);
  const polylineRef = useRef<InstanceType<GoogleMapsApi["Polyline"]> | null>(null);
  const [sdkReady, setSdkReady] = useState(false);

  const browserKey = config.googleMapsApiKey?.trim() ?? "";

  useEffect(() => {
    if (!browserKey) {
      onRendererError?.(
        "GOOGLE_MAPS_BROWSER_API_KEY is not configured. Configure a domain-restricted Google browser key to render Google Maps on web."
      );
      return;
    }

    let cancelled = false;
    onRendererError?.(null);

    void loadGoogleMapsScript(browserKey)
      .then((gmaps) => {
        if (cancelled || !containerRef.current) return;

        const map = new gmaps.Map(containerRef.current, {
          center: { lat: center.latitude, lng: center.longitude },
          zoom,
          disableDefaultUI: !interactive,
          gestureHandling: interactive ? "greedy" : "none",
          mapTypeControl: false,
          streetViewControl: false,
        });

        if (interactive && onSelectCoordinates) {
          map.addListener("click", (ev) => {
            if (!ev.latLng) return;
            onSelectCoordinates({
              latitude: Number(ev.latLng.lat().toFixed(6)),
              longitude: Number(ev.latLng.lng().toFixed(6)),
            });
          });
        }

        mapRef.current = map;
        setSdkReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          onRendererError?.(
            err instanceof Error ? err.message : "Unable to initialize Google Maps."
          );
        }
      });

    return () => {
      cancelled = true;
      for (const m of markerInstancesRef.current) m.setMap(null);
      markerInstancesRef.current = [];
      polylineRef.current?.setMap(null);
      polylineRef.current = null;
      mapRef.current = null;
      setSdkReady(false);
    };
  }, [browserKey, interactive]);

  // ResizeObserver for web layout shifts
  useEffect(() => {
    const el = containerRef.current;
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!el || !map || !gmaps || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      gmaps.event.trigger(map, "resize");
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [sdkReady]);

  // Update camera when center changes
  useEffect(() => {
    mapRef.current?.panTo({ lat: center.latitude, lng: center.longitude });
  }, [center.latitude, center.longitude]);

  // Update markers
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!sdkReady || !map || !gmaps) return;

    for (const m of markerInstancesRef.current) m.setMap(null);
    markerInstancesRef.current = [];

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
      const marker = new gmaps.Marker({
        map,
        position: { lat: item.latitude, lng: item.longitude },
        title: item.title ?? "",
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: MARKER_COLORS[item.kind ?? "pin"],
          fillOpacity: 1,
          strokeColor: "#FFFFFF",
          strokeWeight: 2,
        },
      });

      if (item.title || item.subtitle) {
        const info = new gmaps.InfoWindow({
          content: [item.title, item.subtitle].filter(Boolean).join(" — "),
        });
        marker.addListener("click", () => {
          info.open({ anchor: marker, map });
        });
      }

      markerInstancesRef.current.push(marker);
    }
  }, [sdkReady, markers, selectedCoordinate]);

  // Update route polyline
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!sdkReady || !map || !gmaps) return;

    polylineRef.current?.setMap(null);
    polylineRef.current = null;

    if (!routeGeometry || routeGeometry.coordinates.length < 2) return;

    polylineRef.current = new gmaps.Polyline({
      map,
      path: routeGeometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
      geodesic: true,
      strokeColor: "#235347",
      strokeOpacity: 0.95,
      strokeWeight: 4,
    });
  }, [sdkReady, routeGeometry]);

  if (!browserKey) {
    return (
      <div
        aria-label={ariaLabel}
        className="flex h-full w-full flex-col items-center justify-center bg-amber-50 p-4 text-center"
      >
        <p className="text-xs font-semibold text-amber-900">
          Google Maps Browser API Key Missing
        </p>
        <p className="mt-1 max-w-sm text-[11px] text-amber-800">
          Set <code className="font-mono">GOOGLE_MAPS_BROWSER_API_KEY</code> (HTTP-referrer restricted) in the backend environment to render Google Maps in web portals.
        </p>
      </div>
    );
  }

  return <div ref={containerRef} aria-label={ariaLabel} className="h-full w-full" />;
}
