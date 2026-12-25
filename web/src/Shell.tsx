import { lazy, Suspense, useEffect, useState } from "react";
import { Button as Trigger } from "react-aria-components";
import { Alert, BottomNavigation, Button, Chip, CommandGroup, CommandItem, CommandPalette, Kbd, Menu, MenuItem, MenuSection, MenuSeparator, MenuTrigger, SideNavigation, Skeleton, SkipLink, focusRing, useTheme } from "@windesign-ds/react";
import { RiAddLine, RiCalendarScheduleLine, RiDashboardLine, RiExpandUpDownLine, RiFilmLine, RiFlashlightLine, RiGroupLine, RiMoonLine, RiPulseLine, RiSearchLine, RiSettings3Line, RiSunLine } from "@remixicon/react";
import { accountLabel, autosForMedia, blankAutomation, captionShort } from "./lib";
import { useStore, type View } from "./store";
import { AccountAvatar } from "./components/common";
import { Logo } from "./components/Logo";
import { Automations } from "./pages/Automations";
import { Reels } from "./pages/Reels";
import { Activity } from "./pages/Activity";
import { Accounts } from "./pages/Accounts";
import { Settings } from "./pages/Settings";

const Overview = lazy(() => import("./pages/Overview")); // brings the chart library
const Schedule = lazy(() => import("./pages/Schedule"));
const Editor = lazy(() => import("./components/Editor"));

const PAGES = [
  { id: "overview", label: "Overview", icon: RiDashboardLine },
  { id: "automations", label: "Auto-DMs", icon: RiFlashlightLine },
  { id: "reels", label: "Reels and posts", short: "Reels", icon: RiFilmLine },
  { id: "schedule", label: "Schedule", icon: RiCalendarScheduleLine },
  { id: "activity", label: "Activity", icon: RiPulseLine },
  { id: "accounts", label: "Accounts", icon: RiGroupLine },
  { id: "settings", label: "Settings", icon: RiSettings3Line },
] as const;

const VIEW = { overview: Overview, automations: Automations, reels: Reels, schedule: Schedule, activity: Activity, accounts: Accounts, settings: Settings };

export default function Shell() {
  const { data, view, draft, go } = useStore();
  const [searching, setSearching] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const Page = VIEW[view];
  const label = (p: (typeof PAGES)[number]) => (p.id === "accounts" && !data.owner ? "Account" : p.label);
  const title = label(PAGES.find((p) => p.id === view)!);
  useEffect(() => { document.title = `${title} · InstaDM`; }, [title]);

  const nav = (ids: View[]) =>
    PAGES.filter((p) => ids.includes(p.id)).map((p) => ({
      id: p.id, label: label(p), icon: p.icon, href: "#" + p.id,
      badge: p.id === "automations" ? data.automations.length || undefined : p.id === "accounts" && data.accounts.length > 1 ? data.accounts.length : undefined,
    }));
  const toggleTheme = () => setTheme(resolvedTheme === "dark" ? "light" : "dark");
  const [tone, state] = !data.accountId ? (["neutral", "No account"] as const) : !data.account.ok ? (["rose", "Not connected"] as const) : data.settings.paused ? (["yellow", "Paused"] as const) : (["lime", "Running"] as const);

  return (
    <div className="flex min-h-dvh">
      <SkipLink />
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 overflow-y-auto border-e border-line bg-surface p-4 lg:flex">
        <a href="#overview" className="rounded-control-md px-1 pt-1" aria-label="InstaDM overview"><Logo /></a>
        <AccountSwitcher />
        <SideNavigation aria-label="Main" currentId={view} sections={[{ items: nav(["overview", "automations", "reels", "schedule", "activity"]) }, { title: "Manage", items: nav(["accounts", "settings"]) }]} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-canvas px-4 py-2.5 sm:px-8">
          <div className="min-w-0 flex-1 lg:hidden"><AccountSwitcher /></div>
          <div className="hidden flex-1 lg:block">
            <Trigger onPress={() => setSearching(true)} className={`flex w-80 cursor-pointer items-center gap-2 rounded-control-md border border-line-control bg-surface px-3 py-2 text-body-md text-fg-secondary data-[hovered]:border-line-control-hover ${focusRing}`}>
              <RiSearchLine aria-hidden className="size-4" />
              <span className="flex-1 text-start">Search or jump to…</span>
              <Kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</Kbd>
            </Trigger>
          </div>
          <Chip color={tone}>{state}</Chip>
          <span className="lg:hidden"><Button iconOnly variant="tertiary" leadingIcon={RiSearchLine} aria-label="Search" onPress={() => setSearching(true)} /></span>
          <Button iconOnly variant="tertiary" leadingIcon={resolvedTheme === "dark" ? RiSunLine : RiMoonLine} aria-label={resolvedTheme === "dark" ? "Use light mode" : "Use dark mode"} onPress={toggleTheme} />
        </div>

        <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-6 pb-28 outline-none sm:px-8 sm:pt-8 lg:pb-12">
          {!data.status.storage && (
            <Alert tone="warning" title="Changes won't be saved yet">
              Connect free storage in Vercel: open your project, then Storage → Upstash (Redis) → Connect, and redeploy.
            </Alert>
          )}
          <Suspense fallback={<Skeleton className="h-96" />}><Page /></Suspense>
        </main>
      </div>

      <div className="lg:hidden">
        <BottomNavigation fixed aria-label="Main" currentId={view} onNavigate={(id) => go(id as View)} items={PAGES.filter((p) => p.id !== "accounts" && p.id !== "activity").map((p) => ({ id: p.id, label: "short" in p ? p.short : p.label, icon: p.icon }))} />
      </div>

      <Search isOpen={searching} onOpenChange={setSearching} toggleTheme={toggleTheme} />
      {draft && <Suspense><Editor key={draft.value.id ?? "new"} draft={draft} /></Suspense>}
    </div>
  );
}

function AccountSwitcher() {
  const { data, switchAccount, go } = useStore();
  const account = data.accounts.find((a) => a.id === data.accountId);
  if (!data.owner && account)
    return (
      <p className="flex w-full max-w-64 items-center gap-2.5 px-1 py-2">
        <AccountAvatar account={account} size="sm" />
        <span className="min-w-0 flex-1 truncate text-body-md-strong text-fg">{accountLabel(account)}</span>
      </p>
    );
  return (
    <MenuTrigger>
      <Trigger aria-label={`Instagram account: ${account ? accountLabel(account) : "none"}. Switch account`} className={`flex w-full max-w-64 cursor-pointer items-center gap-2.5 rounded-control-md border border-line bg-surface px-2.5 py-2 text-start data-[hovered]:bg-surface-hover ${focusRing}`}>
        <AccountAvatar account={account} size="sm" />
        <span className="min-w-0 flex-1 truncate text-body-md-strong text-fg">{account ? accountLabel(account) : "Add an account"}</span>
        <RiExpandUpDownLine aria-hidden className="size-4 shrink-0 text-icon-secondary" />
      </Trigger>
      <Menu onAction={(key) => (key === "manage" ? go("accounts") : key !== data.accountId && switchAccount(String(key)))}>
        {data.accounts.length > 0 && (
          <MenuSection title="Switch account">
            {data.accounts.map((a) => <MenuItem key={a.id} id={a.id} textValue={accountLabel(a)} description={a.id === data.accountId ? "Managing now" : a.name || undefined}>{accountLabel(a)}</MenuItem>)}
          </MenuSection>
        )}
        {data.accounts.length > 0 && <MenuSeparator />}
        <MenuItem id="manage" icon={RiGroupLine}>{data.accounts.length ? "Manage accounts" : "Add an account"}</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}

function Search({ isOpen, onOpenChange, toggleTheme }: { isOpen: boolean; onOpenChange: (open: boolean) => void; toggleTheme: () => void }) {
  const { data, media, go, edit, switchAccount } = useStore();
  const others = data.accounts.filter((a) => a.id !== data.accountId);
  return (
    <CommandPalette isOpen={isOpen} onOpenChange={onOpenChange} shortcut="k" aria-label="Search InstaDM" placeholder="Search pages, auto-DMs, reels, accounts" renderEmptyState={() => "Nothing found"}>
      <CommandGroup title="Go to">
        {PAGES.map((p) => <CommandItem key={p.id} id={p.id} icon={p.icon} onAction={() => go(p.id)}>{p.label}</CommandItem>)}
      </CommandGroup>
      <CommandGroup title="Actions">
        {data.accountId && <CommandItem id="new" icon={RiAddLine} keywords={["create", "add"]} onAction={() => edit(blankAutomation())}>New auto-DM</CommandItem>}
        <CommandItem id="theme" icon={RiMoonLine} keywords={["dark", "light", "theme"]} onAction={toggleTheme}>Switch light or dark mode</CommandItem>
      </CommandGroup>
      {data.automations.length > 0 && (
        <CommandGroup title="Auto-DMs">
          {data.automations.map((a) => <CommandItem key={a.id} id={`auto-${a.id}`} icon={RiFlashlightLine} keywords={a.trigger.keywords} onAction={() => edit(a)}>{a.name}</CommandItem>)}
        </CommandGroup>
      )}
      {others.length > 0 && (
        <CommandGroup title="Accounts">
          {others.map((a) => <CommandItem key={a.id} id={`acct-${a.id}`} icon={RiGroupLine} onAction={() => switchAccount(a.id)}>{`Switch to ${accountLabel(a)}`}</CommandItem>)}
        </CommandGroup>
      )}
      {media.items.length > 0 && (
        <CommandGroup title="Reels">
          {media.items.map((m) => (
            <CommandItem key={m.id} id={`reel-${m.id}`} icon={RiFilmLine} keywords={[m.caption ?? ""]} onAction={() => edit(autosForMedia(data.automations, m.id).find((a) => a.scope === "media") ?? blankAutomation(m))}>
              {captionShort(m, 70)}
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </CommandPalette>
  );
}
