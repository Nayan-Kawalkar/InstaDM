import { useEffect, useState, type ReactNode } from "react";
import { Button as AriaButton, type ButtonProps as AriaProps } from "react-aria-components";
import { RiCheckLine, RiFileCopyLine, RiLoader4Line, type RemixiconComponentType } from "@remixicon/react";
import { cx, nativeRing, ring } from "./cx";

const LOOK = {
  primary: "bg-ink text-on-ink shadow-1 data-hovered:bg-ink-hover",
  secondary: "bg-surface text-fg shadow-1 ring-1 ring-inset ring-line data-hovered:bg-muted",
  tertiary: "text-fg-2 data-hovered:bg-hover data-hovered:text-fg",
  danger: "bg-bad text-surface data-hovered:opacity-90",
};
const SIZE = { xs: "h-7 gap-1 px-2.5 text-xs", sm: "h-8 gap-1.5 px-3 text-sm", md: "h-9 gap-1.5 px-3.5 text-base" };
const SQUARE = { xs: "size-7", sm: "size-8", md: "size-9" };

export interface ButtonProps extends Omit<AriaProps, "className" | "children"> {
  variant?: keyof typeof LOOK;
  size?: keyof typeof SIZE;
  leadingIcon?: RemixiconComponentType;
  /** Shows only the icon. Needs an aria-label. */
  iconOnly?: boolean;
  className?: string;
  children?: ReactNode;
}

export function Button({ variant = "primary", size = "md", leadingIcon: Icon, iconOnly, className, children, isPending, ...props }: ButtonProps) {
  return (
    <AriaButton isPending={isPending} {...props} className={cx(
      "relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md font-medium whitespace-nowrap transition-[background-color,color,scale] duration-150 select-none data-pressed:scale-[0.98] data-disabled:cursor-default data-disabled:opacity-45",
      ring, LOOK[variant], iconOnly ? SQUARE[size] : SIZE[size], className)}>
      {Icon && <Icon aria-hidden className={cx("size-4 shrink-0", isPending && "opacity-0")} />}
      {!iconOnly && <span className={cx("inline-flex items-center gap-1.5", isPending && "opacity-0")}>{children}</span>}
      {isPending && <RiLoader4Line aria-hidden className="absolute size-4 animate-spin" />}
    </AriaButton>
  );
}

export const Link = ({ className, ...props }: React.ComponentProps<"a">) => (
  <a {...props} className={cx("rounded-sm font-medium text-accent-fg underline-offset-3 hover:underline", nativeRing, className)} />
);

export function CopyButton({ value, label = "Copy", variant = "secondary", size = "md", className }: { value: string; label?: string; variant?: ButtonProps["variant"]; size?: ButtonProps["size"]; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <Button variant={variant} size={size} className={className} leadingIcon={copied ? RiCheckLine : RiFileCopyLine} onPress={() => void navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})}>
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </Button>
  );
}
