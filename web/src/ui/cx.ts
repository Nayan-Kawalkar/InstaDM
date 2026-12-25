export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
export const ring = "outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-accent";
/** The same ring for plain HTML buttons and links. */
export const nativeRing = "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
