import { CHOVIA_BRAND_ASSETS, cn } from "../tokens.js";

export interface BrandMarkProps {
  portalLabel?: string | undefined;
  inverted?: boolean | undefined;
  variant?: "lockup" | "wordmark" | undefined;
  size?: "sm" | "md" | "lg" | undefined;
  className?: string | undefined;
}

const LOCKUP_SIZE_CLASSES: Record<NonNullable<BrandMarkProps["size"]>, string> = {
  sm: "h-8 w-auto max-w-full",
  md: "h-10 w-auto max-w-full",
  lg: "h-11 w-auto max-w-full",
};

const WORDMARK_SIZE_CLASSES: Record<NonNullable<BrandMarkProps["size"]>, string> = {
  sm: "h-6 w-auto max-w-full",
  md: "h-7 w-auto max-w-full",
  lg: "h-9 w-auto max-w-full",
};

export function BrandMark({
  portalLabel,
  inverted = false,
  variant = "lockup",
  size = "md",
  className,
}: BrandMarkProps) {
  const src =
    variant === "wordmark"
      ? CHOVIA_BRAND_ASSETS.wordmarkSvg
      : inverted
        ? CHOVIA_BRAND_ASSETS.lockupDark
        : CHOVIA_BRAND_ASSETS.lockupLight;

  const imgClass =
    variant === "wordmark"
      ? cn(WORDMARK_SIZE_CLASSES[size], inverted && "brightness-0 invert")
      : LOCKUP_SIZE_CLASSES[size];

  return (
    <div className={cn("inline-flex max-w-full flex-wrap items-center gap-2.5 select-none", className)}>
      <img
        src={src}
        alt="Chovia — Food around you. Made easy."
        style={{ aspectRatio: variant === "wordmark" ? "85 / 31" : "474 / 159" }}
        className={cn("shrink-0 object-contain", imgClass)}
      />
      {portalLabel && (
        <span
          className={cn(
            "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] whitespace-nowrap",
            inverted
              ? "border-white/20 bg-white/10 text-[#E5C965]"
              : "border-[#235347]/20 bg-[#235347]/8 text-[#235347]"
          )}
        >
          {portalLabel}
        </span>
      )}
    </div>
  );
}
