import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Platform,
  Pressable,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from "react-native";
import type {
  GeoCoordinates,
  GeoJsonLineString,
  MapClientConfig,
  MapMarker,
} from "@chovia/types";
import { COLORS } from "../utils/theme";
import { PinIcon } from "./Icons";

export interface ChoviaMapViewProps {
  config?: MapClientConfig | null;
  center: GeoCoordinates;
  zoom?: number;
  markers?: MapMarker[];
  selectedCoordinate?: GeoCoordinates | null;
  routeGeometry?: GeoJsonLineString | null;
  onSelectCoordinates?: (coords: GeoCoordinates) => void;
  showUserLocation?: boolean;
  interactive?: boolean;
  loading?: boolean;
  error?: string | null;
  height?: number;
  externalMapsLabel?: string;
}

const MARKER_PIN_COLORS: Record<NonNullable<MapMarker["kind"]>, string> = {
  restaurant: "#235347",
  rider: "#D4AF37",
  customer: "#0D2621",
  pin: "#235347",
};

function hasNativeViewManager(name: string): boolean {
  if (Platform.OS === "web") return false;
  try {
    return Boolean(UIManager.getViewManagerConfig?.(name));
  } catch {
    return false;
  }
}

function buildMapLibreStyle(config: MapClientConfig): string | Record<string, unknown> | null {
  if (config.styleUrl) {
    return config.styleUrl;
  }
  if (config.tileUrlTemplate) {
    return {
      version: 8,
      sources: {
        "chovia-raster": {
          type: "raster",
          tiles: [config.tileUrlTemplate],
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
  }
  return null;
}

function buildExternalMapUrl(
  config: MapClientConfig | null | undefined,
  center: GeoCoordinates
): string {
  if (config?.stack === "GOOGLE") {
    return `https://www.google.com/maps/search/?api=1&query=${center.latitude},${center.longitude}`;
  }
  return `https://www.openstreetmap.org/?mlat=${center.latitude}&mlon=${center.longitude}#map=16/${center.latitude}/${center.longitude}`;
}

function GoogleNativeRenderer({
  center,
  zoom = 15,
  markers = [],
  selectedCoordinate,
  routeGeometry,
  onSelectCoordinates,
  showUserLocation = false,
  interactive = true,
  height = 200,
}: ChoviaMapViewProps) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
  const mapsModule = require("react-native-maps") as any;
  const MapView = mapsModule.default;
  const { Marker, Polyline, PROVIDER_GOOGLE } = mapsModule;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);

  const delta = Math.max(0.002, 360 / Math.pow(2, zoom));

  useEffect(() => {
    mapRef.current?.animateToRegion?.(
      {
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      },
      300
    );
  }, [center.latitude, center.longitude, delta]);

  const routeCoords = useMemo(
    () =>
      routeGeometry?.coordinates.map(([lng, lat]) => ({
        latitude: lat,
        longitude: lng,
      })) ?? [],
    [routeGeometry]
  );

  return (
    <MapView
      ref={mapRef}
      provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
      style={{ width: "100%", height }}
      initialRegion={{
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      }}
      showsUserLocation={showUserLocation}
      showsMyLocationButton={showUserLocation}
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      onPress={(e: { nativeEvent?: { coordinate?: GeoCoordinates } }) => {
        if (!interactive || !onSelectCoordinates) return;
        const coord = e.nativeEvent?.coordinate;
        if (coord && Number.isFinite(coord.latitude) && Number.isFinite(coord.longitude)) {
          onSelectCoordinates({
            latitude: Number(coord.latitude.toFixed(6)),
            longitude: Number(coord.longitude.toFixed(6)),
          });
        }
      }}
    >
      {markers.map((m) => (
        <Marker
          key={m.id}
          coordinate={{ latitude: m.latitude, longitude: m.longitude }}
          title={m.title}
          description={m.subtitle}
          pinColor={MARKER_PIN_COLORS[m.kind ?? "pin"]}
        />
      ))}
      {selectedCoordinate && (
        <Marker
          coordinate={selectedCoordinate}
          title="Selected Location"
          pinColor="#235347"
        />
      )}
      {routeCoords.length >= 2 && (
        <Polyline coordinates={routeCoords} strokeColor="#235347" strokeWidth={4} />
      )}
    </MapView>
  );
}

function MapLibreNativeRenderer({
  config,
  center,
  zoom = 15,
  markers = [],
  selectedCoordinate,
  routeGeometry,
  onSelectCoordinates,
  showUserLocation = false,
  interactive = true,
  height = 200,
}: ChoviaMapViewProps & { config: MapClientConfig }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
  const maplibre = require("@maplibre/maplibre-react-native") as any;
  const MapView = maplibre.MapView;
  const Camera = maplibre.Camera;
  const PointAnnotation = maplibre.PointAnnotation;
  const ShapeSource = maplibre.ShapeSource;
  const LineLayer = maplibre.LineLayer;
  const UserLocation = maplibre.UserLocation;

  const styleSource = useMemo(() => buildMapLibreStyle(config), [config]);

  if (!styleSource) {
    return (
      <View
        style={{ height }}
        className="items-center justify-center bg-amber-50 px-4"
      >
        <Text className="text-center font-manrope-semibold text-[12px] text-amber-900">
          Map tile/style URL is not configured for {config.stack}.
        </Text>
        <Text className="mt-1 text-center font-manrope text-[11px] text-amber-800">
          Set GEOAPIFY_BROWSER_API_KEY or OSM_TILE_URL in backend configuration.
        </Text>
      </View>
    );
  }

  const mapStyleProp =
    typeof styleSource === "string"
      ? { mapStyle: styleSource }
      : { mapStyle: JSON.stringify(styleSource) };

  const routeFeature =
    routeGeometry && routeGeometry.coordinates.length >= 2
      ? {
          type: "Feature" as const,
          properties: {},
          geometry: routeGeometry,
        }
      : null;

  return (
    <MapView
      style={{ width: "100%", height }}
      {...mapStyleProp}
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      onPress={(feature: { geometry?: { coordinates?: [number, number] } }) => {
        if (!interactive || !onSelectCoordinates) return;
        const coords = feature?.geometry?.coordinates;
        if (coords && coords.length >= 2) {
          onSelectCoordinates({
            longitude: Number(coords[0].toFixed(6)),
            latitude: Number(coords[1].toFixed(6)),
          });
        }
      }}
    >
      <Camera
        zoomLevel={zoom}
        centerCoordinate={[center.longitude, center.latitude]}
        animationDuration={300}
      />
      {showUserLocation && <UserLocation visible />}
      {markers.map((m) => (
        <PointAnnotation
          key={m.id}
          id={m.id}
          coordinate={[m.longitude, m.latitude]}
          title={m.title}
        >
          <View
            style={{ backgroundColor: MARKER_PIN_COLORS[m.kind ?? "pin"] }}
            className="h-6 w-6 items-center justify-center rounded-full border-2 border-white"
          >
            <PinIcon size={12} color={COLORS.white} />
          </View>
        </PointAnnotation>
      ))}
      {selectedCoordinate && (
        <PointAnnotation
          id="selected-coordinate"
          coordinate={[selectedCoordinate.longitude, selectedCoordinate.latitude]}
          title="Selected Location"
        >
          <View className="h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-chovia-green">
            <PinIcon size={14} color={COLORS.white} />
          </View>
        </PointAnnotation>
      )}
      {routeFeature && (
        <ShapeSource id="chovia-route-source" shape={routeFeature}>
          <LineLayer
            id="chovia-route-layer"
            style={{ lineColor: "#235347", lineWidth: 4, lineCap: "round", lineJoin: "round" }}
          />
        </ShapeSource>
      )}
    </MapView>
  );
}

const TILE_SIZE = 256;

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const x = ((lng + 180) / 360) * n * TILE_SIZE;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n * TILE_SIZE;
  return { x, y };
}

function worldPixelToLatLng(px: number, py: number, zoom: number): GeoCoordinates {
  const n = 2 ** zoom;
  const longitude = (px / (n * TILE_SIZE)) * 360 - 180;
  const mercN = Math.PI - (2 * Math.PI * py) / (n * TILE_SIZE);
  const latitude = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(mercN) - Math.exp(-mercN)));
  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  };
}

function RasterTileMapRenderer({
  config,
  center,
  zoom: initialZoom = 15,
  markers = [],
  selectedCoordinate,
  onSelectCoordinates,
  interactive = true,
  height = 200,
}: ChoviaMapViewProps & { config: MapClientConfig }) {
  const [zoom, setZoom] = useState(Math.min(18, Math.max(10, initialZoom)));
  const [layout, setLayout] = useState({ width: 320, height });

  const tileTemplate = config.tileUrlTemplate;
  if (!tileTemplate) {
    return null;
  }

  const centerPx = latLngToWorldPixel(center.latitude, center.longitude, zoom);
  const centerTileX = Math.floor(centerPx.x / TILE_SIZE);
  const centerTileY = Math.floor(centerPx.y / TILE_SIZE);
  const maxTile = 2 ** zoom;

  const tiles: Array<{ key: string; url: string; left: number; top: number }> = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const tx = ((centerTileX + dx) % maxTile + maxTile) % maxTile;
      const ty = centerTileY + dy;
      if (ty < 0 || ty >= maxTile) continue;
      const url = tileTemplate
        .replace("{z}", String(zoom))
        .replace("{x}", String(tx))
        .replace("{y}", String(ty));
      tiles.push({
        key: `${zoom}-${tx}-${ty}`,
        url,
        left: layout.width / 2 + (centerTileX + dx) * TILE_SIZE - centerPx.x,
        top: layout.height / 2 + ty * TILE_SIZE - centerPx.y,
      });
    }
  }

  const renderPinAt = (
    id: string,
    lat: number,
    lng: number,
    color: string,
    size: number
  ) => {
    const pt = latLngToWorldPixel(lat, lng, zoom);
    const left = layout.width / 2 + (pt.x - centerPx.x) - size / 2;
    const top = layout.height / 2 + (pt.y - centerPx.y) - size / 2;
    if (left < -size || top < -size || left > layout.width + size || top > layout.height + size) {
      return null;
    }
    return (
      <View
        key={id}
        pointerEvents="none"
        style={{
          position: "absolute",
          left,
          top,
          width: size,
          height: size,
          backgroundColor: color,
        }}
        className="items-center justify-center rounded-full border-2 border-white shadow-sm"
      >
        <PinIcon size={Math.round(size * 0.5)} color={COLORS.white} />
      </View>
    );
  };

  return (
    <Pressable
      onLayout={(e) => {
        const { width, height: h } = e.nativeEvent.layout;
        if (width > 0 && h > 0) setLayout({ width, height: h });
      }}
      onPress={(e) => {
        if (!interactive || !onSelectCoordinates) return;
        const { locationX, locationY } = e.nativeEvent;
        const targetPx = centerPx.x + (locationX - layout.width / 2);
        const targetPy = centerPx.y + (locationY - layout.height / 2);
        onSelectCoordinates(worldPixelToLatLng(targetPx, targetPy, zoom));
      }}
      style={{ width: "100%", height }}
      className="relative overflow-hidden bg-[#E6ECE8]"
    >
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.url }}
          style={{
            position: "absolute",
            left: tile.left,
            top: tile.top,
            width: TILE_SIZE,
            height: TILE_SIZE,
          }}
          resizeMode="cover"
        />
      ))}

      {markers.map((m) =>
        renderPinAt(m.id, m.latitude, m.longitude, MARKER_PIN_COLORS[m.kind ?? "pin"], 26)
      )}

      {selectedCoordinate &&
        renderPinAt(
          "selected-coordinate",
          selectedCoordinate.latitude,
          selectedCoordinate.longitude,
          COLORS.primary,
          28
        )}

      {markers.length === 0 &&
        !selectedCoordinate &&
        renderPinAt("center-pin", center.latitude, center.longitude, COLORS.primary, 28)}

      {interactive && (
        <View className="absolute right-2 top-2 gap-1">
          <TouchableOpacity
            onPress={() => setZoom((z) => Math.min(18, z + 1))}
            className="h-7 w-7 items-center justify-center rounded-md border border-chovia-border bg-white/95"
          >
            <Text className="font-manrope-bold text-[14px] text-chovia-deep">+</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setZoom((z) => Math.max(10, z - 1))}
            className="h-7 w-7 items-center justify-center rounded-md border border-chovia-border bg-white/95"
          >
            <Text className="font-manrope-bold text-[14px] text-chovia-deep">−</Text>
          </TouchableOpacity>
        </View>
      )}

      <View
        pointerEvents="none"
        className="absolute bottom-1.5 left-2 rounded bg-white/85 px-1.5 py-0.5"
      >
        <Text className="font-manrope text-[9px] text-chovia-muted">
          {config.attribution}
        </Text>
      </View>
    </Pressable>
  );
}

export function ChoviaMapView(props: ChoviaMapViewProps) {
  const {
    config,
    center,
    markers = [],
    routeGeometry = null,
    onSelectCoordinates,
    showUserLocation = false,
    loading = false,
    error = null,
    height = 200,
    externalMapsLabel,
  } = props;

  const isGoogle = (config?.renderProvider ?? "GOOGLE") === "GOOGLE";
  const canRenderGoogleNative = isGoogle && hasNativeViewManager("AIRMap");
  const canRenderMapLibreNative =
    !isGoogle && (hasNativeViewManager("MLRNMapView") || hasNativeViewManager("RCTMGLMapView"));

  const handleNudge = (dLat: number, dLng: number) => {
    if (!onSelectCoordinates || loading) return;
    onSelectCoordinates({
      latitude: Number((center.latitude + dLat).toFixed(6)),
      longitude: Number((center.longitude + dLng).toFixed(6)),
    });
  };

  return (
    <View className="gap-2">
      <View
        style={{ height }}
        className="relative w-full overflow-hidden rounded-[12px] border border-chovia-border bg-chovia-background"
      >
        {canRenderGoogleNative ? (
          <GoogleNativeRenderer {...props} />
        ) : canRenderMapLibreNative && config ? (
          <MapLibreNativeRenderer {...props} config={config} />
        ) : config?.tileUrlTemplate ? (
          <RasterTileMapRenderer {...props} config={config} />
        ) : (
          <View className="h-full w-full items-center justify-center bg-[#EDF2EF] px-4">
            <View className="mb-1.5 h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-chovia-green">
              <PinIcon size={16} color={COLORS.white} />
            </View>
            <Text className="font-manrope-semibold text-[12px] text-chovia-deep">
              {center.latitude.toFixed(5)}, {center.longitude.toFixed(5)}
            </Text>
            <Text className="mt-0.5 text-center font-manrope text-[11px] text-chovia-muted">
              {config
                ? `Configure public map tiles for ${config.stack} to preview the map.`
                : "Loading map configuration..."}
            </Text>
            {markers.length > 0 && (
              <Text className="mt-1 font-manrope text-[11px] text-chovia-subtle">
                {markers.length} marker{markers.length === 1 ? "" : "s"}
                {showUserLocation ? " • User GPS" : ""}
                {routeGeometry ? ` • Route (${routeGeometry.coordinates.length} pts)` : ""}
              </Text>
            )}
          </View>
        )}

        {loading && (
          <View className="absolute inset-0 items-center justify-center bg-white/60">
            <ActivityIndicator size="small" color={COLORS.primary} />
          </View>
        )}

        {error && (
          <View className="absolute bottom-2 left-2 right-2 rounded-lg bg-red-50 px-2.5 py-1.5">
            <Text className="font-manrope text-[11px] text-chovia-error">{error}</Text>
          </View>
        )}
      </View>

      {onSelectCoordinates && (
        <View className="flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => handleNudge(0.0005, 0)}
            disabled={loading}
            className="rounded-full border border-chovia-border px-3 py-1"
          >
            <Text className="font-manrope text-[11px] text-chovia-deep">↑ North</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleNudge(-0.0005, 0)}
            disabled={loading}
            className="rounded-full border border-chovia-border px-3 py-1"
          >
            <Text className="font-manrope text-[11px] text-chovia-deep">↓ South</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleNudge(0, -0.0005)}
            disabled={loading}
            className="rounded-full border border-chovia-border px-3 py-1"
          >
            <Text className="font-manrope text-[11px] text-chovia-deep">← West</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => handleNudge(0, 0.0005)}
            disabled={loading}
            className="rounded-full border border-chovia-border px-3 py-1"
          >
            <Text className="font-manrope text-[11px] text-chovia-deep">East →</Text>
          </TouchableOpacity>
        </View>
      )}

      {externalMapsLabel && (
        <TouchableOpacity
          onPress={() => void Linking.openURL(buildExternalMapUrl(config, center))}
          className="items-center rounded-[12px] border border-chovia-border bg-chovia-card py-2.5"
        >
          <Text className="font-manrope-semibold text-[12px] text-chovia-green">
            {externalMapsLabel}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
