import type { ReactNode } from "react";
import { RiAlertLine, RiArrowRightSLine, RiChat3Line, RiCheckLine, RiFilmLine, RiLinkM, RiMessage3Line, RiUserFollowLine, type RemixiconComponentType } from "@remixicon/react";
import { plural } from "../lib";
import type { Account, Automation, Media } from "../types";
import { Avatar, cx } from "../ui";

export const PageHeader = ({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) => (
  <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
    <div className="min-w-0">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      {description && <p className="mt-1 max-w-xl text-base text-fg-2">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>
);

/** Filters above a list. Stacks on phones. */
export const Toolbar = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2.5">{children}</div>;

export const Count = ({ children }: { children: number }) => <span className="ms-1.5 font-normal text-fg-2 tabular-nums">{children}</span>;

export const AccountAvatar = ({ account, size }: { account?: Account; size?: "sm" | "md" | "lg" }) => <Avatar size={size} src={account?.picture} name={account?.username ?? "?"} />;

/** A reel's cover, or a film icon when Instagram gives none. */
export function Cover({ media, className }: { media?: Media; className: string }) {
  return (
    <span className={cx("relative grid shrink-0 place-items-center overflow-hidden bg-muted text-fg-3", className)}>
      <RiFilmLine aria-hidden className="size-5" />
      {media?.thumb && <img key={media.thumb} src={media.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}

export const CheckRow = ({ ok, title, children }: { ok: boolean; title: string; children: ReactNode }) => {
  const Icon = ok ? RiCheckLine : RiAlertLine;
  return (
    <li className="flex gap-3 py-3">
      <Icon aria-hidden className={cx("mt-0.5 size-4.5 shrink-0", ok ? "text-good" : "text-bad")} />
      <div className="min-w-0"><p className="font-medium">{title}</p><p className="text-sm text-fg-2">{children}</p></div>
    </li>
  );
};

export const Metric = ({ value, label }: { value: string; label: string }) => (
  <span className="flex w-18 flex-col items-end"><span className="font-medium tabular-nums">{value}</span><span className="text-xs text-fg-2">{label}</span></span>
);

const Step = ({ icon: Icon, children }: { icon: RemixiconComponentType; children: ReactNode }) => (
  <span className="inline-flex min-w-0 items-center gap-1.5"><Icon aria-hidden className="size-3.5 shrink-0 text-fg-3" /><span className="truncate">{children}</span></span>
);
const Then = () => <RiArrowRightSLine aria-label="then" className="size-3.5 shrink-0 text-fg-3" />;

/** What an auto-DM does, in the order it happens: comment, follow, links. */
export function Path({ a }: { a: Automation }) {
  const { keywords, anyComment } = a.trigger;
  const links = a.delivery.resources.length;
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-fg-2">
      <Step icon={RiChat3Line}>{anyComment || !keywords.length ? "Any comment" : keywords.slice(0, 2).map((k) => `“${k}”`).join(" or ") + (keywords.length > 2 ? ` +${keywords.length - 2}` : "")}</Step>
      <Then />
      {a.requireFollow && <><Step icon={RiUserFollowLine}>Follows you</Step><Then /></>}
      <Step icon={links ? RiLinkM : RiMessage3Line}>{links ? plural(links, "link") : "Message"}</Step>
    </span>
  );
}
