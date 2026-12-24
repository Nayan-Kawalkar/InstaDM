import type { ReactNode } from "react";
import { Avatar, SegmentedControl, SegmentedControlItem } from "@windesign-ds/react";
import { RiAlertLine, RiCheckLine, RiFilmLine } from "@remixicon/react";
import type { Account, Media } from "../types";

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-display-sm text-fg">{title}</h1>
        <p className="mt-1 max-w-2xl text-body-md text-fg-secondary">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: ReactNode }[] }) {
  return (
    <SegmentedControl className="w-fit max-w-full" aria-label={label} selectedKeys={[value]} onSelectionChange={(keys) => { for (const k of keys) onChange(k as T); }}>
      {options.map((o) => <SegmentedControlItem key={o.id} id={o.id}>{o.label}</SegmentedControlItem>)}
    </SegmentedControl>
  );
}

export const Count = ({ children }: { children: number }) => <span className="ms-1 text-fg-secondary tabular-nums">{children}</span>;

export const AccountAvatar = ({ account, size = "md" }: { account?: Account; size?: "sm" | "md" | "lg" }) => (
  <Avatar size={size} src={account?.picture ?? undefined} initials={(account?.username ?? "?")[0].toUpperCase()} alt="" />
);

/** A reel's cover, or a film icon when Instagram gives none. */
export function Cover({ media, className }: { media?: Media; className: string }) {
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden bg-muted text-icon-tertiary ${className}`}>
      <RiFilmLine aria-hidden className="size-5" />
      {media?.thumb && <img src={media.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}

export function CheckRow({ ok, title, children }: { ok: boolean; title: string; children: ReactNode }) {
  const Icon = ok ? RiCheckLine : RiAlertLine;
  return (
    <li className="flex gap-3 border-t border-line py-3 first:border-t-0">
      <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${ok ? "bg-status-success text-status-success-fg" : "bg-status-danger text-status-danger-fg"}`}>
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-body-md-strong text-fg">{title}</p>
        <p className="text-body-sm text-fg-secondary">{children}</p>
      </div>
    </li>
  );
}

export const Metric = ({ value, label }: { value: string; label: string }) => (
  <span className="flex min-w-16 flex-col items-end">
    <span className="text-body-md-strong text-fg tabular-nums">{value}</span>
    <span className="text-caption text-fg-secondary">{label}</span>
  </span>
);
