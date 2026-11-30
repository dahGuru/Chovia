import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiClientError } from "../services/api";
import {
  formatLocationApiError,
  isLocationRequestCancelled,
  locationService,
} from "../services/locationService";

vi.mock("../utils/env", () => ({
  ENV: { API_URL: "http://localhost:4000/api/v1" },
}));

vi.mock("../services/tokenStorage", () => ({
  tokenStorage: {
    getAccessToken: vi.fn().mockResolvedValue(null),
    getRefreshToken: vi.fn().mockResolvedValue(null),
    setTokens: vi.fn().mockResolvedValue(undefined),
    clearTokens: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("expo-location", () => ({
  PermissionStatus: { GRANTED: "granted", DENIED: "denied", UNDETERMINED: "undetermined" },
  Accuracy: { Balanced: 3 },
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  hasServicesEnabledAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
}));

vi.mock("react-native", () => ({
  Linking: { openSettings: vi.fn() },
  Platform: { OS: "web" },
}));

describe("Customer Mobile Location Service", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("forwards AbortSignal on autocomplete and queries /locations/nearby", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValueOnce({
      data: {
        predictions: [
          {
            placeId: "geoapify_1",
            placeProvider: "GEOAPIFY",
            description: "Allen Avenue, Ikeja, Lagos, Nigeria",
            mainText: "Allen Avenue",
            secondaryText: "Ikeja, Lagos",
          },
        ],
      },
    });

    const controller = new AbortController();
    const predictions = await locationService.autocomplete("Allen", "tok-1", controller.signal);
    expect(predictions).toHaveLength(1);
    expect(getSpy).toHaveBeenCalledWith("/locations/autocomplete", {
      params: { input: "Allen", sessionToken: "tok-1" },
      signal: controller.signal,
    });

    getSpy.mockResolvedValueOnce({
      data: {
        places: [
          {
            placeId: "geoapify_nb_1",
            placeProvider: "GEOAPIFY",
            name: "SPAR Market",
            formattedAddress: "Adeola Odeku Street, Lagos, Nigeria",
            latitude: 6.4275,
            longitude: 3.4205,
            category: "supermarket",
            distanceMeters: 160,
            countryCode: "NG",
          },
        ],
        provider: "GEOAPIFY",
      },
    });

    const nearby = await locationService.nearbySearch({
      latitude: 6.4281,
      longitude: 3.4219,
      radiusMeters: 2000,
      category: "supermarket",
      limit: 5,
    });
    expect(nearby.places).toHaveLength(1);
    expect(getSpy).toHaveBeenCalledWith("/locations/nearby", {
      params: {
        lat: 6.4281,
        lon: 3.4219,
        radius: 2000,
        category: "supermarket",
        limit: 5,
      },
    });
  });

  it("classifies cancelled requests and formats provider/network errors cleanly", () => {
    expect(isLocationRequestCancelled({ code: "ERR_CANCELED" })).toBe(true);
    expect(isLocationRequestCancelled({ name: "AbortError" })).toBe(true);
    expect(isLocationRequestCancelled(new Error("boom"))).toBe(false);

    expect(
      formatLocationApiError(new ApiClientError(0, "NETWORK_ERROR", "Network Error"), "Fallback")
    ).toContain("No internet connection");
    expect(
      formatLocationApiError(
        new ApiClientError(504, "MAPPING_PROVIDER_TIMEOUT", "Timed out"),
        "Fallback"
      )
    ).toContain("timed out");
    expect(
      formatLocationApiError(
        new ApiClientError(501, "MAPPING_CAPABILITY_UNSUPPORTED", "Unsupported"),
        "Fallback"
      )
    ).toContain("not supported");
  });
});
