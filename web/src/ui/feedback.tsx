import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button as AriaButton, Disclosure as AriaDisclosure, DisclosurePanel, Heading, Label, ProgressBar as AriaProgress } from "react-aria-components";
import { RiAlertLine, RiArrowRightSLine, RiCheckboxCircleFill, RiCloseLine, RiErrorWarningFill, RiInformationFill, type RemixiconComponentType } from "@remixicon/react";
import { cx, ring } from "./cx";

// ---------- toasts ----------
interface Toast { id: number; tone: "good" | "bad" | "info"; title: string; description?: string }
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const publish = (list: Toast[]) => { toasts = list; listeners.forEach((l) => l()); };
const push = (tone: Toast["tone"]) => (title: string, o: { description?: string } = {}) => publish([...toasts.slice(-2), { id: nextId++, tone, title, ...o }]);
const drop = (id: number) => publish(toasts.filter((t) => t.id !== id));
export const toast = { success: push("good"), error: push("bad"), show: push("info") };

const TOAST_ICON = { good: RiCheckboxCircleFill, bad: RiErrorWarningFill, info: RiInformationFill };
const TEXT = { good: "text-good", bad: "text-bad", info: "text-accent-fg" };

export function Toaster() {
  const list = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => toasts);
  // data-react-aria-top-layer keeps toasts readable while a dialog is open.
  return createPortal(
    <div data-react-aria-top-layer="true" role="region" aria-label="Notifications" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-60 flex flex-col items-center gap-2 lg:inset-x-auto lg:end-6 lg:bottom-6 lg:items-end">
      {list.map((t) => <ToastCard key={t.id} t={t} />)}
    </div>, document.body);
}

function ToastCard({ t }: { t: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => drop(t.id), t.tone === "bad" ? 9000 : 3500);
    return () => clearTimeout(timer);
  }, [t]);
  const Icon = TOAST_ICON[t.tone];
  return (
    <div className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg bg-raised p-3.5 shadow-2 transition duration-200 ease-out starting:translate-y-3 starting:opacity-0">
      <Icon aria-hidden className={cx("mt-px size-5 shrink-0", TEXT[t.tone])} />
      <div className="min-w-0 flex-1"><p className="font-medium wrap-anywhere">{t.title}</p>{t.description && <p className="mt-0.5 text-sm text-fg-2 wrap-anywhere">{t.description}</p>}</div>
      <AriaButton aria-label="Dismiss" onPress={() => drop(t.id)} className={cx("grid size-6 cursor-pointer place-items-center rounded-sm text-fg-2 data-hovered:bg-hover", ring)}><RiCloseLine aria-hidden className="size-4" /></AriaButton>
    </div>
  );
}

// ---------- messages in the page ----------
export function Alert({ tone, title, children, actions, announce }: { tone: "warning" | "danger"; title: string; children?: ReactNode; actions?: ReactNode; announce?: "assertive" }) {
  const bad = tone === "danger";
  return (
    <div role={announce ? "alert" : undefined} className={cx("flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg p-4", bad ? "bg-bad-soft" : "bg-warn-soft")}>
      <RiAlertLine aria-hidden className={cx("mt-px size-5 shrink-0", bad ? "text-bad" : "text-warn")} />
      <div className="min-w-0 flex-1 basis-56"><p className="font-medium">{title}</p>{children && <div className="mt-0.5 text-sm text-fg-2 wrap-anywhere">{children}</div>}</div>
      {actions}
    </div>
  );
}

export const EmptyState = ({ icon: Icon, title, description, actions, small }: { icon?: RemixiconComponentType; title: string; description: string; actions?: ReactNode; small?: boolean }) => (
  <div className={cx("flex flex-col items-center px-6 text-center", small ? "py-10" : "py-20")}>
    {Icon && <Icon aria-hidden className="mb-4 size-7 text-fg-3" />}
    <p className={small ? "font-medium" : "font-display text-xl font-semibold"}>{title}</p>
    <p className="mt-1 max-w-sm text-fg-2">{description}</p>
    {actions && <div className="mt-5">{actions}</div>}
  </div>
);

export const Skeleton = ({ className }: { className: string }) => <div aria-hidden className={cx("animate-pulse-soft rounded-lg bg-muted", className)} />;
export const Loading = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => <div role="status" className={className}><span className="sr-only">{label}</span>{children}</div>;

export function ProgressBar({ label, value, hint }: { label: string; value?: number; hint?: string }) {
  return (
    <AriaProgress value={value} isIndeterminate={value === undefined} className="flex flex-col gap-2">
      {({ percentage, valueText }) => (
        <>
          <div className="flex justify-between gap-3 text-sm"><Label className="truncate font-medium">{label}</Label><span className="text-fg-2 tabular-nums">{value === undefined ? "" : valueText}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={cx("h-full rounded-full bg-accent transition-[width]", value === undefined && "w-1/3 animate-pulse-soft")} style={value === undefined ? undefined : { width: `${percentage}%` }} /></div>
          {hint && <p className="text-xs text-fg-2">{hint}</p>}
        </>
      )}
    </AriaProgress>
  );
}

export const Disclosure = ({ title, children, defaultExpanded }: { title: string; children: ReactNode; defaultExpanded?: boolean }) => (
  <AriaDisclosure defaultExpanded={defaultExpanded} className="group">
    <Heading className="flex"><AriaButton slot="trigger" className={cx("-ms-1 flex cursor-pointer items-center gap-1 rounded-sm py-0.5 pe-2 text-sm font-medium text-fg-2 data-hovered:text-fg", ring)}><RiArrowRightSLine aria-hidden className="size-4 transition-transform group-data-expanded:rotate-90" />{title}</AriaButton></Heading>
    <DisclosurePanel><div className="pt-3">{children}</div></DisclosurePanel>
  </AriaDisclosure>
);
