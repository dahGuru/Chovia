"use client";

import { useState } from "react";
import type {
  GeoCoordinates,
  GeoJsonLineString,
  MapClientConfig,
  MapMarker,
} from "@chovia/types";
import { LoadingSpinner } from "./StateViews.js";
import { GoogleWebMapRenderer } from "./map/GoogleWebMapRenderer.js";
import { MapLibreWebMapRenderer } from "./map/MapLibreWebMapRenderer.js";

export interface ChoviaMapProps {
  config?: MapClientConfig | null;
  center: GeoCoordinates;
  zoom?: number;
  markers?: MapMarker[];
  selectedCoordinate?: GeoCoordinates | null;
  routeGeometry?: GeoJsonLineString | null;
  showUserLocation?: boolean;
  onSelectCoordinates?: (coords: GeoCoordinates) => void;
  interactive?: boolean;
  loading?: boolean;
  error?: string | null;
  heightClassName?: string;
  ariaLabel?: string;
}

export function ChoviaMap({
  config,
  center,
  zoom = 14,
  markers = [],
  selectedCoordinate = null,
  routeGeometry = null,
  onSelectCoordinates,
  interactive = true,
  loading = false,
  error = null,
  heightClassName = "h-64",
  ariaLabel = "Interactive CHOVIA map",
}: ChoviaMapProps) {
  const [rendererError, setRendererError] = useState<string | null>(null);
  const effectiveError = error ?? rendererError;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-[#CBD8D1] bg-[#E8EFEA] ${heightClassName}`}
    >
      {!config ? (
        <div
          aria-label={ariaLabel}
          className="flex h-full w-full flex-col items-center justify-center bg-[#EDF2EF] p-4 text-center"
        >
          <LoadingSpinner className="h-5 w-5" />
          <p className="mt-2 text-xs text-[#52665F]">Loading map configuration...</p>
        </div>
      ) : config.renderProvider === "GOOGLE" ? (
        <GoogleWebMapRenderer
          config={config}
          center={center}
          zoom={zoom}
          markers={markers}
          selectedCoordinate={selectedCoordinate}
          routeGeometry={routeGeometry}
          onSelectCoordinates={onSelectCoordinates}
          interactive={interactive}
          ariaLabel={ariaLabel}
          onRendererError={setRendererError}
        />
      ) : (
        <MapLibreWebMapRenderer
          config={config}
          center={center}
          zoom={zoom}
          markers={markers}
          selectedCoordinate={selectedCoordinate}
          routeGeometry={routeGeometry}
          onSelectCoordinates={onSelectCoordinates}
          interactive={interactive}
          ariaLabel={ariaLabel}
          onRendererError={setRendererError}
        />
      )}

      {loading && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
          <LoadingSpinner className="h-5 w-5" />
        </div>
      )}

      {effectiveError && (
        <div className="absolute left-2 right-2 top-2 z-20 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700">
          {effectiveError}
        </div>
      )}

      <div className="pointer-events-none absolute bottom-2 right-2 z-10 rounded bg-white/90 px-2 py-0.5 text-[10px] text-[#52665F]">
        {config?.attribution ?? "© CHOVIA Maps"} ({config?.stack ?? "LOADING"})
      </div>
    </div>
  );
}
