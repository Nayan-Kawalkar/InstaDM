import { useState, type ReactNode } from "react";
import { CopyButton } from "./button";
import { cx } from "./cx";

/** One group of related content. */
export const Card = ({ as: Tag = "div", className, children, ...props }: { as?: "div" | "section" | "li" | "article"; className?: string; children: ReactNode; "aria-label"?: string }) => (
  <Tag {...props} className={cx("rounded-lg border bg-surface", className)}>{children}</Tag>
);
export const CardHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div className="flex items-start justify-between gap-4 px-5 pt-4.5">
    <div className="min-w-0"><h2 className="font-display text-lg font-semibold">{title}</h2>{description && <p className="mt-0.5 text-sm text-fg-2">{description}</p>}</div>
    {action && <div className="-my-0.5 shrink-0">{action}</div>}
  </div>
);

const TONE = { neutral: "bg-muted text-fg-2", accent: "bg-accent-soft text-accent-fg", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad" };
export type Tone = keyof typeof TONE;
export const Badge = ({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cx("inline-flex h-5.5 max-w-full items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap", TONE[tone], className)}>{children}</span>
);

const DOT = { good: "bg-good", warn: "bg-warn", bad: "bg-bad", neutral: "bg-fg-3" };
/** A state in words, with a dot. */
export const Status = ({ tone, children }: { tone: keyof typeof DOT; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap text-fg-2"><span aria-hidden className={cx("size-2 rounded-full", DOT[tone])} />{children}</span>
);

export function Avatar({ src, name, size = "md" }: { src?: string | null; name: string; size?: "sm" | "md" | "lg" }) {
  const [broken, setBroken] = useState<string | null>(null); // the address that failed; a newer one may work
  return (
    <span aria-hidden className={cx("grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent-soft font-medium text-accent-fg", { sm: "size-6 text-xs", md: "size-9 text-base", lg: "size-11 text-lg" }[size])}>
      {src && broken !== src ? <img src={src} alt="" referrerPolicy="no-referrer" className="size-full object-cover" onError={() => setBroken(src)} /> : (name[0] ?? "?").toUpperCase()}
    </span>
  );
}

export const Kbd = ({ children }: { children: string }) => <kbd className="rounded-[5px] px-1.5 font-sans text-xs text-fg-3 ring-1 ring-line ring-inset">{children}</kbd>;

export const CodeBlock = ({ title, code }: { title: string; code: string }) => (
  <div className="overflow-hidden rounded-lg bg-sunken ring-1 ring-line ring-inset">
    <div className="flex items-center justify-between gap-3 py-1.5 ps-4 pe-1.5"><p className="text-sm text-fg-2">{title}</p><CopyButton value={code} size="xs" variant="tertiary" /></div>
    <pre className="px-4 pb-4 font-mono text-sm whitespace-pre-wrap wrap-anywhere">{code}</pre>
  </div>
);
