export const CHOVIA_COLORS = {
  primary: "#235347",
  primaryHover: "#1B4137",
  deep: "#0D2621",
  deepMuted: "#163830",
  gold: "#D4AF37",
  goldSoft: "#FBF7E6",
  background: "#F5F7F6",
  backgroundSubtle: "#ECF1EE",
  surface: "#FFFFFF",
  surfaceMuted: "#F8FAF9",
  border: "#E2EBE6",
  borderStrong: "#C8D6CE",
  textPrimary: "#0D2621",
  textSecondary: "#52665F",
  textMuted: "#64786E",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
} as const;

export const CHOVIA_RADII = {
  card: "16px",
  button: "12px",
  input: "12px",
  pill: "9999px",
} as const;

export const CHOVIA_SHADOWS = {
  card: "0 1px 2px rgba(13, 38, 33, 0.04), 0 4px 12px rgba(13, 38, 33, 0.03)",
  elevated: "0 8px 24px -4px rgba(13, 38, 33, 0.08), 0 2px 6px rgba(13, 38, 33, 0.04)",
  modal: "0 20px 50px -12px rgba(13, 38, 33, 0.25)",
} as const;

export const CHOVIA_BRAND_ASSETS = {
  lockupLight: "/brand/chovia-lockup-light.png",
  lockupDark: "/brand/chovia-lockup-dark.png",
  wordmarkPng: "/brand/chovia-wordmark.png",
  wordmarkSvg: "/brand/chovia-wordmark.svg",
  tagline: "Food around you. Made easy.",
} as const;

export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
