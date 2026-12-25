import { lazy, Suspense, useEffect, useState } from "react";
import { RiAddLine, RiCalendarScheduleLine, RiClaudeLine, RiExpandUpDownLine, RiFilmLine, RiFlashlightLine, RiHome5Line, RiInstagramLine, RiMenuLine, RiMoonLine, RiPulseLine, RiSearchLine, RiSettings3Line, RiStackLine, RiSunLine, RiYoutubeLine, type RemixiconComponentType } from "@remixicon/react";
import { autosForMedia, blankAutomation, brandLabel, captionShort, handle, scopeSummary } from "./lib";
import { Overview, Schedule, fetchPage } from "./pages";
import { useStore, type View } from "./store";
import type { Account } from "./types";
import { BrandMark } from "./components/Brand";
import { Logo } from "./components/Logo";
import { Automations } from "./pages/Automations";
import { Instagram } from "./pages/Instagram";
import { YouTube } from "./pages/YouTube";
import { Activity } from "./pages/Activity";
import { Claude } from "./pages/Claude";
import { Brands } from "./pages/Brands";
import { Settings } from "./pages/Settings";
import { Alert, Button, CommandPalette, Kbd, Menu, MenuItem, MenuSection, MenuSeparator, MenuTrigger, Modal, Skeleton, Status, Trigger, cx, nativeRing, useTheme } from "./ui";

const Editor = lazy(() => import("./components/Editor"));

const PAGES: Record<View, { label: string; icon: RemixiconComponentType }> = {
  overview: { label: "Home", icon: RiHome5Line },
  automations: { label: "Auto-DMs", icon: RiFlashlightLine },
  activity: { label: "Activity", icon: RiPulseLine },
  schedule: { label: "Schedule", icon: RiCalendarScheduleLine },
  instagram: { label: "Instagram", icon: RiInstagramLine },
  youtube: { label: "YouTube", icon: RiYoutubeLine },
  accounts: { label: "Brands", icon: RiStackLine },
  claude: { label: "Claude", icon: RiClaudeLine },
  settings: { label: "Settings", icon: RiSettings3Line },
};
const GROUPS: { title?: string; items: View[] }[] = [{ items: ["overview"] }, { title: "Automate", items: ["automations", "activity"] }, { title: "Posts", items: ["schedule", "instagram", "youtube"] }];
const MORE: View[] = ["instagram", "youtube", "activity", "accounts", "claude", "settings"];
const VIEW = { overview: Overview, automations: Automations, schedule: Schedule, instagram: Instagram, youtube: YouTube, activity: Activity, accounts: Brands, claude: Claude, settings: Settings };

export default function Shell() {
  const { data, view, draft } = useStore();
  const [searching, setSearching] = useState(false);
  const Page = VIEW[view];
  const { label } = PAGES[view];
  useEffect(() => { document.title = `${label} · InstaDM`; }, [label]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      setSearching((s) => !s);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }} className="fixed start-3 top-3 z-50 -translate-y-20 rounded-md bg-ink px-4 py-2 font-medium text-on-ink focus:translate-y-0">Skip to content</a>
      <Sidebar onSearch={() => setSearching(true)} />
      <div className="flex min-w-0 flex-1 flex-col lg:p-2 lg:ps-0">
        <div className="sticky top-0 z-20 flex items-center gap-1 border-b bg-canvas px-3 py-2 lg:hidden">
          <div className="min-w-0 flex-1"><BrandSwitcher /></div>
          <BotState />
          <Button iconOnly variant="tertiary" leadingIcon={RiSearchLine} aria-label="Search" onPress={() => setSearching(true)} />
        </div>
        <main id="main" tabIndex={-1} className="flex-1 bg-surface outline-none lg:rounded-xl lg:border">
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-6 pb-32 sm:px-8 sm:pt-9 lg:pb-16">
            {!data.status.storage && (
              <Alert tone="warning" title="Changes won't be saved yet">Connect free storage in Vercel: open your project, then Storage → Upstash (Redis) → Connect, and redeploy.</Alert>
            )}
            <Suspense fallback={<Skeleton className="h-96" />}><Page key={data.accountId} /></Suspense>
          </div>
        </main>
      </div>
      <PhoneBar />
      {searching && <Search onClose={() => setSearching(false)} />}
      {draft && <Suspense><Editor key={draft.value.id ?? "new"} draft={draft} /></Suspense>}
    </div>
  );
}

function BotState() {
  const { data } = useStore();
  if (!data.accountId) return <Status tone="neutral">No brand</Status>;
  if (!data.account.ok) return <Status tone={data.accounts.find((a) => a.id === data.accountId)?.instagram === false ? "neutral" : "bad"}>No Instagram</Status>;
  return data.settings.paused ? <Status tone="warn">Paused</Status> : <Status tone="good">Running</Status>;
}

function ThemeButton() {
  const { resolved, setTheme } = useTheme();
  const dark = resolved === "dark";
  return <Button iconOnly size="sm" variant="tertiary" leadingIcon={dark ? RiSunLine : RiMoonLine} aria-label={dark ? "Use light mode" : "Use dark mode"} onPress={() => setTheme(dark ? "light" : "dark")} />;
}

function Sidebar({ onSearch }: { onSearch: () => void }) {
  const { data } = useStore();
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col gap-5 overflow-y-auto p-3 [scrollbar-width:none] lg:flex">
      <a href="#overview" className={cx("w-fit rounded-md px-2 pt-2", nativeRing)} aria-label="InstaDM home"><Logo /></a>
      <BrandSwitcher />
      <div className="flex gap-2">
        <Create><Button leadingIcon={RiAddLine} isDisabled={!data.accountId} className="flex-1">Create</Button></Create>
        <Trigger onPress={onSearch} aria-label="Search" className="flex h-9 items-center gap-2 rounded-md px-2.5 text-fg-2 ring-1 ring-line ring-inset data-hovered:bg-hover">
          <RiSearchLine aria-hidden className="size-4" /><Kbd>{/Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</Kbd>
        </Trigger>
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-5">
        {GROUPS.map((g, i) => (
          <div key={i}>
            {g.title && <p className="px-2.5 pb-1 text-xs text-fg-2">{g.title}</p>}
            <ul className="flex flex-col gap-px">{g.items.map((id) => <NavItem key={id} id={id} />)}</ul>
          </div>
        ))}
        <ul className="mt-auto flex flex-col gap-px"><NavItem id="accounts" />{data.owner && <NavItem id="claude" />}<NavItem id="settings" /></ul>
      </nav>
      <div className="flex items-center justify-between border-t pt-3 ps-2.5"><BotState /><ThemeButton /></div>
    </aside>
  );
}

function NavItem({ id }: { id: View }) {
  const { data, view } = useStore();
  const { label, icon: Icon } = PAGES[id];
  const on = view === id;
  const count = id === "automations" ? data.automations.length : id === "accounts" && data.accounts.length > 1 ? data.accounts.length : 0;
  return (
    <li>
      <a href={"#" + id} onPointerEnter={() => fetchPage(id)} onFocus={() => fetchPage(id)} aria-current={on ? "page" : undefined} className={cx("flex h-8 items-center gap-2.5 rounded-md px-2.5 transition-colors", nativeRing, on ? "bg-surface font-medium text-fg shadow-1 ring-1 ring-line ring-inset" : "text-fg-2 hover:bg-hover hover:text-fg")}>
        <Icon aria-hidden className={cx("size-4", on && "text-accent-fg")} /><span className="flex-1">{label}</span>{count > 0 && <span className="text-xs text-fg-3 tabular-nums">{count}</span>}
      </a>
    </li>
  );
}

/** The two things people come here to make. */
function Create({ children }: { children: React.ReactElement }) {
  const { edit, compose } = useStore();
  return (
    <MenuTrigger>
      {children}
      <Menu onAction={(k) => (k === "auto" ? edit(blankAutomation()) : compose(true))}>
        <MenuItem id="auto" icon={RiFlashlightLine} description="Reply to comments with your links">Auto-DM</MenuItem>
        <MenuItem id="post" icon={RiCalendarScheduleLine} description="Schedule to Instagram and YouTube">Post</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}

function PhoneBar() {
  const { data, view, go } = useStore();
  const { resolved, setTheme } = useTheme();
  const [more, setMore] = useState(false);
  const tab = "flex h-13 flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-xs";
  const Item = ({ id }: { id: View }) => {
    const { label, icon: Icon } = PAGES[id];
    return <a href={"#" + id} onPointerEnter={() => fetchPage(id)} onFocus={() => fetchPage(id)} aria-current={view === id ? "page" : undefined} className={cx(tab, nativeRing, view === id ? "font-medium text-accent-fg" : "text-fg-2")}><Icon aria-hidden className="size-5" />{label}</a>;
  };
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex items-center border-t bg-canvas px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden">
        <Item id="overview" /><Item id="automations" />
        <div className="flex flex-1 justify-center"><Create><Button iconOnly leadingIcon={RiAddLine} aria-label="Create" isDisabled={!data.accountId} className="size-11! rounded-full!" /></Create></div>
        <Item id="schedule" />
        <Trigger onPress={() => setMore(true)} className={cx(tab, MORE.includes(view) ? "font-medium text-accent-fg" : "text-fg-2")}><RiMenuLine aria-hidden className="size-5" />More</Trigger>
      </nav>
      {more && (
        <Modal title="More" onClose={() => setMore(false)}>
          <ul className="flex flex-col pb-4">
            {MORE.filter((id) => id !== "claude" || data.owner).map((id) => {
              const { label, icon: Icon } = PAGES[id];
              return <li key={id}><Trigger onPress={() => { setMore(false); go(id); }} className="flex h-12 w-full items-center gap-3 rounded-md px-2 text-lg data-hovered:bg-hover"><Icon aria-hidden className="size-5 text-fg-2" />{label}</Trigger></li>;
            })}
            <li><Trigger onPress={() => setTheme(resolved === "dark" ? "light" : "dark")} className="flex h-12 w-full items-center gap-3 rounded-md px-2 text-lg data-hovered:bg-hover">{resolved === "dark" ? <RiSunLine aria-hidden className="size-5 text-fg-2" /> : <RiMoonLine aria-hidden className="size-5 text-fg-2" />}{resolved === "dark" ? "Use light mode" : "Use dark mode"}</Trigger></li>
          </ul>
        </Modal>
      )}
    </>
  );
}

/** Which Instagram and YouTube a brand is made of. */
const pair = (a: Account) => [handle(a), a.youtube].filter(Boolean).join(" + ") || "Nothing connected yet";

function BrandSwitcher() {
  const { data, switchAccount, go } = useStore();
  const brand = data.accounts.find((a) => a.id === data.accountId);
  const name = brand ? brandLabel(brand) : "Create a brand";
  const face = <><BrandMark brand={brand} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{name}</span>{brand && <span className="block truncate text-xs text-fg-2">{pair(brand)}</span>}</span></>;
  if (!data.owner && brand) return <div className="flex items-center gap-2.5 px-2 py-1.5">{face}</div>;
  return (
    <MenuTrigger>
      <Trigger aria-label={brand ? `Brand: ${name}. Switch brand` : name} className="flex w-full max-w-64 items-center gap-2.5 rounded-md px-2 py-1.5 text-start data-hovered:bg-hover">
        {face}<RiExpandUpDownLine aria-hidden className="size-4 shrink-0 text-fg-3" />
      </Trigger>
      <Menu onAction={(key) => (key === "manage" ? go("accounts") : key !== data.accountId && switchAccount(String(key)))}>
        {data.accounts.length > 0 && <MenuSection title="Switch brand">{data.accounts.map((a) => <MenuItem key={a.id} id={a.id} textValue={brandLabel(a)} leading={<BrandMark brand={a} size="sm" />} selected={a.id === data.accountId} description={pair(a)}>{brandLabel(a)}</MenuItem>)}</MenuSection>}
        {data.accounts.length > 0 && <MenuSeparator />}
        <MenuItem id="manage" icon={RiStackLine}>{data.accounts.length ? "Manage brands" : "Create a brand"}</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}

function Search({ onClose }: { onClose: () => void }) {
  const { data, media, go, edit, compose, switchAccount } = useStore();
  const { resolved, setTheme } = useTheme();
  const has = Boolean(data.accountId);
  return (
    <CommandPalette label="Search InstaDM" placeholder="Search pages, auto-DMs, reels" onClose={onClose} groups={[
      { title: "Go to", items: Object.entries(PAGES).filter(([id]) => id !== "claude" || data.owner).map(([id, p]) => ({ id, label: p.label, icon: p.icon, run: () => go(id as View) })) },
      { title: "Actions", items: [
        ...(has ? [{ id: "new-auto", label: "New auto-DM", icon: RiAddLine, words: "create add", run: () => edit(blankAutomation()) }, { id: "new-post", label: "Schedule a post", icon: RiCalendarScheduleLine, words: "create add youtube reel", run: () => compose(true) }] : []),
        { id: "theme", label: resolved === "dark" ? "Use light mode" : "Use dark mode", icon: resolved === "dark" ? RiSunLine : RiMoonLine, words: "theme", run: () => setTheme(resolved === "dark" ? "light" : "dark") },
      ] },
      { title: "Auto-DMs", items: data.automations.map((a) => ({ id: `auto-${a.id}`, label: a.name, icon: RiFlashlightLine, words: [...a.trigger.keywords, scopeSummary(a)].join(" "), run: () => edit(a) })) },
      { title: "Brands", items: data.accounts.filter((a) => a.id !== data.accountId).map((a) => ({ id: `acct-${a.id}`, label: `Switch to ${brandLabel(a)}`, icon: RiStackLine, words: `${a.username ?? ""} ${a.youtube ?? ""}`, run: () => switchAccount(a.id) })) },
      { title: "Reels", items: media.items.map((m) => ({ id: `reel-${m.id}`, label: captionShort(m, 70), icon: RiFilmLine, words: m.caption, run: () => edit(autosForMedia(data.automations, m.id).find((a) => a.scope === "media") ?? blankAutomation(m)) })) },
    ]} />
  );
}
