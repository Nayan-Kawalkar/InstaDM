import { brandLabel } from "../lib";
import type { Account } from "../types";
import { cx } from "../ui";

/** White text reads clearly on each of these, in light and dark. */
export const BRAND_COLORS = [["Blue", "#2b5cf0"], ["Green", "#0b7a5b"], ["Violet", "#7a3fe0"], ["Pink", "#c02a6b"], ["Orange", "#b4500b"], ["Slate", "#475467"]] as const;

/** A brand's own mark, so you can tell at a glance which one you're in. */
export function BrandMark({ brand, size = "md" }: { brand?: Account; size?: "sm" | "md" | "lg" }) {
  const letter = brand ? brandLabel(brand).replace(/^@|^Account …/, "")[0] : "?";
  return (
    <span aria-hidden style={{ background: BRAND_COLORS[brand?.color ?? 0]?.[1] ?? BRAND_COLORS[0][1] }}
      className={cx("grid shrink-0 place-items-center font-display font-semibold text-white uppercase", { sm: "size-7 rounded-md text-sm", md: "size-9 rounded-lg text-base", lg: "size-11 rounded-lg text-xl" }[size])}>{letter}</span>
  );
}
