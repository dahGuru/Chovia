import { afterEach, describe, it, expect } from "vitest";
import {
  CUSTOMER_PLATFORM_FEE_ENABLED,
  __setCustomerPlatformFeeEnabledForTest,
  isCustomerPlatformFeeEnabled,
  formatCurrency,
  calculatePlatformFee,
  calculateDeliveryFee,
  calculateRestaurantCommission,
  calculateDeliveryCommission,
  calculateRiderEarnings,
  BASE_DELIVERY_FEE_MINOR,
  toMinorUnits,
} from "../utils/money.js";
import { calculateHaversineDistanceKm } from "../utils/geo.js";

describe("Monetary & Currency Utilities", () => {
  afterEach(() => {
    __setCustomerPlatformFeeEnabledForTest(null);
  });

  it("should format minor currency units into human-readable NGN string", () => {
    expect(formatCurrency(10000)).toBe("NGN 100.00");
    expect(formatCurrency(250050)).toBe("NGN 2500.50");
    expect(formatCurrency(0)).toBe("NGN 0.00");
  });

  it("converts stored decimal money to kobo without floating-point rounding", () => {
    expect(toMinorUnits("8100.00")).toBe(810000n);
    expect(toMinorUnits("0.01")).toBe(1n);
    expect(() => toMinorUnits("1.005")).toThrow(/two fraction digits/);
  });

  it("keeps CUSTOMER_PLATFORM_FEE_ENABLED false in production default and returns 0 when disabled", () => {
    expect(CUSTOMER_PLATFORM_FEE_ENABLED).toBe(false);
    expect(isCustomerPlatformFeeEnabled()).toBe(false);
    expect(calculatePlatformFee(760_000)).toBe(0);
    expect(calculatePlatformFee(100_000)).toBe(0);
    expect(calculatePlatformFee(1_000_000)).toBe(0);
  });

  it("should calculate platform fees with minimum threshold and rounding when switch is enabled", () => {
    __setCustomerPlatformFeeEnabledForTest(true);
    expect(isCustomerPlatformFeeEnabled()).toBe(true);

    // 3% of 1,000 NGN (100,000 kobo) = 30 NGN (3,000 kobo) -> clamped to minimum 100 NGN (10,000 kobo).
    expect(calculatePlatformFee(100_000)).toBe(10_000);

    // Verified example: 3% of 7,600 NGN (760,000 kobo) = 228 NGN (22,800 kobo).
    expect(calculatePlatformFee(760_000)).toBe(22_800);

    // 3% of 10,000 NGN (1,000,000 kobo) = 300 NGN (30,000 kobo).
    expect(calculatePlatformFee(1_000_000)).toBe(30_000);

    // Rounding check: 3% of 333,350 kobo = 10,000.5 -> rounded to 10,001 kobo.
    expect(calculatePlatformFee(333_350)).toBe(10_001);
  });

  it("should calculate restaurant commission (15%), delivery commission (20%), and rider earnings (80%)", () => {
    // 15% of ₦7,600 (760,000 kobo) = ₦1,140 (114,000 kobo)
    expect(calculateRestaurantCommission(760_000)).toBe(114_000);
    // 20% of ₦500 (50,000 kobo) = ₦100 (10,000 kobo)
    expect(calculateDeliveryCommission(50_000)).toBe(10_000);
    // ₦500 - ₦100 = ₦400 (40,000 kobo)
    expect(calculateRiderEarnings(50_000)).toBe(40_000);
  });

  it("should calculate delivery fees based on distance", () => {
    // Distance <= 2km = base delivery fee (500 NGN = 50000 kobo)
    expect(calculateDeliveryFee(1.5)).toBe(BASE_DELIVERY_FEE_MINOR);
    expect(calculateDeliveryFee(2.0)).toBe(BASE_DELIVERY_FEE_MINOR);

    // Distance 4.5km = base fee + 3 extra km * 100 NGN = 500 + 300 = 800 NGN (80000 kobo)
    expect(calculateDeliveryFee(4.5)).toBe(80000);
  });
});

describe("Geospatial Haversine Distance Calculations", () => {
  it("should calculate distance between two coordinates", () => {
    // Coordinates in Lagos: Ikeja (6.6018, 3.3515) to Victoria Island (6.4281, 3.4219)
    const distanceKm = calculateHaversineDistanceKm(6.6018, 3.3515, 6.4281, 3.4219);
    expect(distanceKm).toBeGreaterThan(15);
    expect(distanceKm).toBeLessThan(25);
  });

  it("should return 0 distance for identical coordinates", () => {
    const distanceKm = calculateHaversineDistanceKm(6.5244, 3.3792, 6.5244, 3.3792);
    expect(distanceKm).toBe(0);
  });
});
