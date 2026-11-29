/**
 * Currency and monetary math utilities for CHOVIA.
 * All monetary amounts in database & internal contracts are integer minor units (kobo).
 * 100 kobo = 1 NGN.
 */

export const CURRENCY = "NGN";
export const MIN_ORDER_AMOUNT_MINOR = 10000; // 100 NGN
export const DEFAULT_PLATFORM_FEE_MINOR = 10000; // 100 NGN minimum platform fee when enabled
export const BASE_DELIVERY_FEE_MINOR = 50000; // 500 NGN base fee
export const PER_KM_DELIVERY_FEE_MINOR = 10000; // 100 NGN per km
export const RESTAURANT_COMMISSION_RATE = 0.15; // 15% of menu subtotal
export const DELIVERY_COMMISSION_RATE = 0.20; // 20% of delivery fee

// The single line to change when CHOVIA starts or stops charging customers.
export const CUSTOMER_PLATFORM_FEE_ENABLED = false;

let customerPlatformFeeOverrideForTest: boolean | undefined;

export function isCustomerPlatformFeeEnabled(): boolean {
  return customerPlatformFeeOverrideForTest ?? CUSTOMER_PLATFORM_FEE_ENABLED;
}

/**
 * Test-only seam so automated tests can verify both enabled and disabled
 * platform-fee states without modifying production source files.
 */
export function __setCustomerPlatformFeeEnabledForTest(enabled: boolean | undefined): void {
  if (process.env["NODE_ENV"] !== "test" && !process.env["VITEST"]) {
    throw new Error("Platform fee test override is restricted to automated test execution.");
  }
  customerPlatformFeeOverrideForTest = enabled;
}

export function formatCurrency(amountMinor: number, currency = CURRENCY): string {
  const major = (amountMinor / 100).toFixed(2);
  return `${currency} ${major}`;
}

export function calculateDeliveryFee(distanceKm: number): number {
  if (distanceKm <= 2) {
    return BASE_DELIVERY_FEE_MINOR;
  }
  const extraKm = Math.ceil(distanceKm - 2);
  return BASE_DELIVERY_FEE_MINOR + extraKm * PER_KM_DELIVERY_FEE_MINOR;
}

export function calculatePlatformFee(subtotalMinor: number): number {
  if (subtotalMinor <= 0 || !isCustomerPlatformFeeEnabled()) {
    return 0;
  }
  // 3% of subtotal or minimum flat fee of 100 NGN
  const percentageFee = Math.round(subtotalMinor * 0.03);
  return Math.max(DEFAULT_PLATFORM_FEE_MINOR, percentageFee);
}

export function calculateRestaurantCommission(subtotalMinor: number): number {
  if (subtotalMinor <= 0) {
    return 0;
  }
  return Math.round(subtotalMinor * RESTAURANT_COMMISSION_RATE);
}

export function calculateDeliveryCommission(deliveryFeeMinor: number): number {
  if (deliveryFeeMinor <= 0) {
    return 0;
  }
  return Math.round(deliveryFeeMinor * DELIVERY_COMMISSION_RATE);
}

export function calculateRiderEarnings(
  deliveryFeeMinor: number,
  deliveryCommissionMinor = calculateDeliveryCommission(deliveryFeeMinor)
): number {
  return Math.max(0, deliveryFeeMinor - deliveryCommissionMinor);
}
