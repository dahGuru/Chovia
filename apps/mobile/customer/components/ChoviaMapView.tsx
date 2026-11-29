import React, { useEffect, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform,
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
        ) : (
          <View className="h-full w-full items-center justify-center bg-[#EDF2EF] px-4">
            <View className="mb-1.5 h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-chovia-green">
              <PinIcon size={16} color={COLORS.white} />
            </View>
            <Text className="font-manrope-semibold text-[12px] text-chovia-deep">
              {center.latitude.toFixed(5)}, {center.longitude.toFixed(5)}
            </Text>
            <Text className="mt-0.5 text-center font-manrope text-[11px] text-chovia-muted">
              {Platform.OS === "web"
                ? `Web preview (${config?.stack ?? "GOOGLE"})`
                : `Native map requires an Expo dev build (${config?.stack ?? "GOOGLE"})`}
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
