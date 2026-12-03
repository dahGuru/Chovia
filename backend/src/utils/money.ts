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
export const INITIAL_RESTAURANT_COMMISSION_RATE_BPS = 1500;
export const DELIVERY_COMMISSION_RATE = 0.2; // 20% of delivery fee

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

/** Convert a persisted two-decimal NGN value to kobo without floating-point math. */
export function toMinorUnits(value: unknown): bigint {
  const decimal = typeof value === "string" ? value.trim() : String(value);
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(decimal);
  if (!match) throw new Error("Money value must have at most two fraction digits");
  const whole = BigInt(match[2]!);
  const fraction = BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  const minor = whole * 100n + fraction;
  return match[1] === "-" ? -minor : minor;
}

/** Convert ledger minor units to the API's integer amount representation safely. */
export function minorUnitsToSafeNumber(value: bigint): number {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new Error("Money amount exceeds the API integer range");
  return amount;
}

export function toMinorNumber(value: unknown): number {
  return minorUnitsToSafeNumber(toMinorUnits(value));
}

function roundIntegerRatio(value: number, numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(value))
    throw new Error("Money amount must be a safe integer in minor units");
  const rounded =
    (BigInt(value) * BigInt(numerator) + BigInt(Math.floor(denominator / 2))) / BigInt(denominator);
  return minorUnitsToSafeNumber(rounded);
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
  const percentageFee = roundIntegerRatio(subtotalMinor, 3, 100);
  return Math.max(DEFAULT_PLATFORM_FEE_MINOR, percentageFee);
}

export function calculateRestaurantCommission(
  subtotalMinor: number,
  rateBps = INITIAL_RESTAURANT_COMMISSION_RATE_BPS,
): number {
  if (subtotalMinor <= 0) {
    return 0;
  }
  if (!Number.isInteger(rateBps) || rateBps < 0 || rateBps > 10000) {
    throw new Error("Restaurant commission rate must be between 0 and 10000 basis points");
  }
  return roundIntegerRatio(subtotalMinor, rateBps, 10000);
}

export function calculateDeliveryCommission(deliveryFeeMinor: number): number {
  if (deliveryFeeMinor <= 0) {
    return 0;
  }
  return roundIntegerRatio(deliveryFeeMinor, 20, 100);
}

export function calculateRiderEarnings(
  deliveryFeeMinor: number,
  deliveryCommissionMinor = calculateDeliveryCommission(deliveryFeeMinor),
): number {
  return Math.max(0, deliveryFeeMinor - deliveryCommissionMinor);
}
