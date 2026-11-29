import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Linking, Platform } from "react-native";
import type { GeoCoordinates, MapClientConfig, RouteCalculationResult } from "@chovia/types";
import { api } from "./api";
import { riderDeliveryService } from "./riderDeliveryService";
import { tokenStorage } from "./tokenStorage";

export const RIDER_BACKGROUND_LOCATION_TASK = "chovia-rider-background-location";
export const RIDER_LOCATION_UPDATE_INTERVAL_MS = 5_000;

export type { GeoCoordinates };

export type PermissionState = "granted" | "denied" | "undetermined";

export class LocationAccessError extends Error {
  public readonly code: "PERMISSION_DENIED" | "SERVICES_DISABLED" | "UNAVAILABLE";

  constructor(code: "PERMISSION_DENIED" | "SERVICES_DISABLED" | "UNAVAILABLE", message: string) {
    super(message);
    this.name = "LocationAccessError";
    this.code = code;
  }
}

function mapPermissionStatus(status: Location.PermissionStatus): PermissionState {
  if (status === Location.PermissionStatus.GRANTED) return "granted";
  if (status === Location.PermissionStatus.DENIED) return "denied";
  return "undetermined";
}

if (Platform.OS !== "web" && typeof TaskManager.defineTask === "function") {
  try {
    if (!TaskManager.isTaskDefined(RIDER_BACKGROUND_LOCATION_TASK)) {
      TaskManager.defineTask<{ locations?: Location.LocationObject[] }>(
        RIDER_BACKGROUND_LOCATION_TASK,
        async ({ data, error }) => {
          if (error || !data?.locations?.length) {
            return;
          }
          const latest = data.locations[data.locations.length - 1];
          const latitude = latest?.coords?.latitude;
          const longitude = latest?.coords?.longitude;
          if (
            typeof latitude !== "number" ||
            typeof longitude !== "number" ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude)
          ) {
            return;
          }
          const token = await tokenStorage.getAccessToken();
          if (!token) {
            return;
          }
          try {
            await riderDeliveryService.updateLocation(latitude, longitude);
          } catch {
            // Best-effort background sync; foreground watcher retries on next interval
          }
        }
      );
    }
  } catch {
    // TaskManager may not be active in non-native test runtimes
  }
}

export const locationService = {
  async getForegroundPermissionStatus(): Promise<PermissionState> {
    const { status } = await Location.getForegroundPermissionsAsync();
    return mapPermissionStatus(status);
  },

  async requestForegroundPermission(): Promise<boolean> {
    const { status } = await Location.requestForegroundPermissionsAsync();
    return status === Location.PermissionStatus.GRANTED;
  },

  async getBackgroundPermissionStatus(): Promise<PermissionState> {
    if (Platform.OS === "web") {
      return "denied";
    }
    try {
      const { status } = await Location.getBackgroundPermissionsAsync();
      return mapPermissionStatus(status);
    } catch {
      return "denied";
    }
  },

  async requestBackgroundPermission(): Promise<boolean> {
    if (Platform.OS === "web") {
      return false;
    }
    try {
      const { status } = await Location.requestBackgroundPermissionsAsync();
      return status === Location.PermissionStatus.GRANTED;
    } catch {
      return false;
    }
  },

  async openDeviceSettings(): Promise<void> {
    await Linking.openSettings().catch(() => undefined);
  },

  async getCurrentCoordinates(): Promise<GeoCoordinates> {
    const granted = await locationService.requestForegroundPermission();
    if (!granted) {
      throw new LocationAccessError(
        "PERMISSION_DENIED",
        "Location permission is required to go online and receive nearby deliveries. Please enable location access in your device settings."
      );
    }

    try {
      const servicesEnabled = await Location.hasServicesEnabledAsync();
      if (!servicesEnabled) {
        throw new LocationAccessError(
          "SERVICES_DISABLED",
          "Device location services (GPS) are turned off. Please enable GPS to go online."
        );
      }
    } catch (err) {
      if (err instanceof LocationAccessError) {
        throw err;
      }
      // On web or environments where hasServicesEnabledAsync is unsupported, proceed to getCurrentPositionAsync
    }

    try {
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });

      const { latitude, longitude } = position.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new LocationAccessError(
          "UNAVAILABLE",
          "Unable to acquire valid GPS coordinates. Please try again in an open area."
        );
      }

      return { latitude, longitude };
    } catch (err) {
      if (err instanceof LocationAccessError) {
        throw err;
      }
      throw new LocationAccessError(
        "UNAVAILABLE",
        err instanceof Error
          ? err.message
          : "Unable to determine your current GPS position. Please try again."
      );
    }
  },

  async watchForegroundLocation(
    onCoordinates: (coords: GeoCoordinates) => void,
    intervalMs = RIDER_LOCATION_UPDATE_INTERVAL_MS
  ): Promise<() => void> {
    const granted = await locationService.requestForegroundPermission();
    if (!granted) {
      throw new LocationAccessError(
        "PERMISSION_DENIED",
        "Location permission is required to stream live rider GPS updates."
      );
    }

    let lastDispatchedAt = 0;
    const subscription = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: intervalMs,
        distanceInterval: 5,
      },
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          return;
        }
        const now = Date.now();
        if (now - lastDispatchedAt < Math.max(1_000, intervalMs - 1_000)) {
          return;
        }
        lastDispatchedAt = now;
        onCoordinates({ latitude, longitude });
      }
    );

    return () => {
      subscription.remove();
    };
  },

  async startBackgroundLocationUpdates(): Promise<boolean> {
    if (Platform.OS === "web") {
      return false;
    }
    try {
      const fgGranted = await locationService.requestForegroundPermission();
      if (!fgGranted) return false;
      const bgGranted = await locationService.requestBackgroundPermission();
      if (!bgGranted) return false;

      const started = await Location.hasStartedLocationUpdatesAsync(RIDER_BACKGROUND_LOCATION_TASK);
      if (started) {
        return true;
      }

      await Location.startLocationUpdatesAsync(RIDER_BACKGROUND_LOCATION_TASK, {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 10_000,
        distanceInterval: 15,
        deferredUpdatesInterval: 10_000,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "CHOVIA Rider Live Location",
          notificationBody: "Sharing your live delivery location while online.",
          notificationColor: "#047857",
        },
      });
      return true;
    } catch {
      return false;
    }
  },

  async stopBackgroundLocationUpdates(): Promise<void> {
    if (Platform.OS === "web") {
      return;
    }
    try {
      const started = await Location.hasStartedLocationUpdatesAsync(RIDER_BACKGROUND_LOCATION_TASK);
      if (started) {
        await Location.stopLocationUpdatesAsync(RIDER_BACKGROUND_LOCATION_TASK);
      }
    } catch {
      // Ignore stop failures when task manager is unavailable (e.g. Expo Go)
    }
  },

  async getMapConfig(): Promise<MapClientConfig> {
    const { data } = await api.get<MapClientConfig>("/locations/config");
    return data;
  },

  async calculateRoute(
    origin: GeoCoordinates,
    destination: GeoCoordinates
  ): Promise<RouteCalculationResult> {
    const { data } = await api.post<RouteCalculationResult>("/locations/route", {
      origin,
      destination,
    });
    return data;
  },
};
