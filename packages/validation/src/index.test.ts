import { describe, expect, it } from "vitest";
import {
  AUTH_CONSTRAINTS,
  MAP_STACKS,
  NIGERIA_BOUNDS,
  isValidEmail,
  isValidPhoneNumber,
  normalizeNigerianAddressText,
  normalizeNigerianPhone,
  isValidLatitude,
  isValidLongitude,
  isWithinNigeriaBounds,
} from "./index.js";

describe("Shared Validation Constraints", () => {
  it("validates well-formed email addresses", () => {
    expect(isValidEmail("user@chovia.ng")).toBe(true);
    expect(isValidEmail("invalid-email")).toBe(false);
  });

  it("validates E.164 phone numbers", () => {
    expect(isValidPhoneNumber("+2348012345678")).toBe(true);
    expect(isValidPhoneNumber("not-a-phone")).toBe(false);
  });

  it("normalizes Nigerian local and E.164 numbers safely", () => {
    expect(normalizeNigerianPhone("08054093095")).toBe("+2348054093095");
    expect(normalizeNigerianPhone("0805 409 3095")).toBe("+2348054093095");
    expect(normalizeNigerianPhone("0901-234-5678")).toBe("+2349012345678");
    expect(normalizeNigerianPhone("2348054093095")).toBe("+2348054093095");
    expect(normalizeNigerianPhone("+2348054093095")).toBe("+2348054093095");
    expect(normalizeNigerianPhone("+447911123456")).toBe("+447911123456");
    expect(normalizeNigerianPhone("0805409")).toBeNull();
    expect(normalizeNigerianPhone("00054093095")).toBeNull();
    expect(normalizeNigerianPhone("+23408054093095")).toBeNull();
    expect(normalizeNigerianPhone("abc-1234567")).toBeNull();
    expect(normalizeNigerianPhone("")).toBeNull();
  });

  it("validates coordinate boundaries", () => {
    expect(isValidLatitude(6.5244)).toBe(true);
    expect(isValidLatitude(95)).toBe(false);
    expect(isValidLongitude(3.3792)).toBe(true);
    expect(isValidLongitude(190)).toBe(false);
  });

  it("exports required auth constraints", () => {
    expect(AUTH_CONSTRAINTS.password.minLength).toBe(8);
    expect(AUTH_CONSTRAINTS.otp.length).toBe(6);
  });

  it("validates Nigeria geographic bounds and normalizes Nigerian addresses", () => {
    expect(MAP_STACKS).toEqual(["GOOGLE", "GEOAPIFY_MAPLIBRE", "OPENSTREETMAP"]);
    expect(NIGERIA_BOUNDS.minLat).toBe(4.15);
    expect(isWithinNigeriaBounds(6.5244, 3.3792)).toBe(true); // Lagos
    expect(isWithinNigeriaBounds(9.0765, 7.4682)).toBe(true); // Abuja
    expect(isWithinNigeriaBounds(51.5074, -0.1278)).toBe(false); // London
    expect(isWithinNigeriaBounds(5.6037, -0.187)).toBe(false); // Accra
    expect(normalizeNigerianAddressText("  14   Market Road ,  Ekpoma ,  Nigeria  ")).toBe(
      "14 Market Road, Ekpoma, Nigeria"
    );
  });
});
