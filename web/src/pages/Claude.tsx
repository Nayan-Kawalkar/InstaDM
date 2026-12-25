import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RiBracesLine, RiClaudeLine, RiExternalLinkLine, RiKey2Line, RiTerminalBoxLine, type RemixiconComponentType } from "@remixicon/react";
import { api, errorText } from "../api";
import { BrandMark } from "../components/Brand";
import { PageHeader } from "../components/common";
import { brandLabel, timeAgo } from "../lib";
import { useStore } from "../store";
import type { AccountsData, ManagedAccount } from "../types";
import { Alert, Button, Card, CardHeader, CodeBlock, CopyButton, Disclosure, EmptyState, ReadOnly, Segmented, Select, Skeleton, cx, nativeRing, toast } from "../ui";

type Way = "app" | "code" | "key";
const WAYS: { id: Way; icon: RemixiconComponentType; title: string; text: string }[] = [
  { id: "app", icon: RiClaudeLine, title: "Claude app", text: "On the web, computer or phone" },
  { id: "code", icon: RiTerminalBoxLine, title: "Claude Code", text: "Can also upload files from your computer" },
  { id: "key", icon: RiBracesLine, title: "Other apps", text: "Cursor, VS Code and others, with a key" },
];
const ASK = ["Schedule this video for the next free time on both platforms", "Make an auto-DM: when someone comments LINK, send them my guide", "Which reels did best this month, and what did people ask?"];
const ALL = "all";
const address = location.origin + "/api/mcp";

/** Connecting Claude, and everything that's connected. */
export function Claude() {
  const { data, confirm } = useStore();
  const [info, setInfo] = useState<AccountsData | null>(null);
  const [error, setError] = useState("");
  const [way, setWay] = useState<Way>("app");
  const known = useRef<Set<string> | null>(null);

  const show = useCallback((next: AccountsData) => {
    // Something new since last time: it was connected in another tab or app.
    if (known.current && next.claudeApps.some((a) => !known.current!.has(a.id))) toast.success("Claude is connected", { description: "Ask it to “list my InstaDM accounts”." });
    known.current = new Set(next.claudeApps.map((a) => a.id));
    setInfo(next);
    setError("");
  }, []);
  const load = useCallback(() => api<AccountsData>("/api/accounts").then(show, (e) => setError(errorText(e))), [show]);
  useEffect(() => {
    if (!data.owner) return;
    void load();
    const back = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange", back);
    addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      removeEventListener("focus", back);
    };
  }, [load, data.owner]);

  async function send<T>(body: { action: string; id?: string | null }) {
    try {
      const r = await api<AccountsData & T>("/api/accounts", { body });
      show(r);
      return r;
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
      return null;
    }
  }

  if (!data.owner) return <EmptyState icon={RiClaudeLine} title="Only the owner can connect Claude" description="Ask the person who gave you this login." />;
  const brands = info?.accounts ?? [];
  const links = info ? [
    ...info.claudeApps.map((a) => ({ id: a.id, icon: a.app === "code" ? RiTerminalBoxLine : RiClaudeLine, name: a.app === "code" ? "Claude Code" : "Claude app", brands: a.brands, lastUsed: a.lastUsed, since: a.createdAt, action: "disconnectClaude", gone: a.app === "code" ? "Claude Code" : "Claude" })),
    ...[{ id: null as string | null, claude: info.claude }, ...brands].filter((k) => k.claude?.active).map((k) => ({ id: k.id, icon: RiKey2Line, name: "Key", brands: k.id ? [k.id] : null, lastUsed: k.claude!.lastUsed ?? null, since: k.claude!.createdAt ?? null, action: "revokeClaudeKey", gone: "Every app that uses this key" })),
  ] : [];

  return (
    <>
      <PageHeader title="Claude" description="Tell Claude what you want in plain words. It plans posts, makes auto-DMs and answers comments for you." />
      {error && <Alert tone="danger" title="Couldn't load your connections" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}

      <Card as="section">
        <CardHeader title="Connect" />
        <div role="radiogroup" aria-label="Where do you use Claude?" className="grid gap-2.5 px-5 pt-4 sm:grid-cols-3">
          {WAYS.map(({ id, icon: Icon, title, text }) => (
            <label key={id} className={cx("flex cursor-pointer items-center gap-3 rounded-lg p-3.5 ring-1 ring-inset transition-colors sm:flex-col sm:items-start has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent", way === id ? "bg-accent-soft ring-accent" : "ring-line-strong hover:bg-hover")}>
              <input type="radio" name="way" className="sr-only" checked={way === id} onChange={() => setWay(id)} />
              <Icon aria-hidden className={cx("size-6 shrink-0", way === id ? "text-accent-fg" : "text-fg-2")} />
              <span><span className="block font-medium">{title}</span><span className="block text-sm text-fg-2">{text}</span></span>
            </label>
          ))}
        </div>
        <div className="p-5 pt-6">
          {way === "app" && (
            <Steps>
              <Step title="Copy your InstaDM address"><ReadOnly label="Address" value={address}><CopyButton value={address} size="xs" /></ReadOnly></Step>
              <Step title="Add it to Claude" text="Press Add, then Add custom connector, and paste the address. Name it InstaDM. If Claude asks how to sign in, choose OAuth.">
                <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener" className={cx("flex h-8 w-fit items-center gap-1.5 rounded-md bg-ink px-3 text-sm font-medium text-on-ink shadow-1 transition-colors hover:bg-ink-hover", nativeRing)}>Open Claude's connectors<RiExternalLinkLine aria-label="(opens in a new tab)" className="size-4" /></a>
              </Step>
              <Step title="Press Connect, then Allow" text="Claude brings you back here to choose your brands. After that it also works in Claude on your phone." />
            </Steps>
          )}
          {way === "code" && (
            <Steps>
              <Step title="Add InstaDM" text="Run this in a terminal, such as PowerShell."><Command code={`claude mcp add --transport http --scope user instadm ${address}`} /></Step>
              <Step title="Log in" text="Your browser opens this site. Choose your brands and press Allow."><Command code="claude mcp login instadm" /></Step>
              <Step title="Start a new Claude Code session" text="Ask it to “list my InstaDM accounts”." />
            </Steps>
          )}
          {way === "key" && <KeySetup brands={brands} all={Boolean(info?.claude?.active)} create={(id) => send<{ key: string }>({ action: "createClaudeKey", id })} />}
          {way !== "key" && (
            <div className="mt-6 border-t pt-4">
              <Disclosure title="Something not working?">
                <ul className="flex max-w-prose list-disc flex-col gap-2 ps-5 text-sm text-fg-2">
                  {way === "app" ? <>
                    <li>A free Claude plan allows one custom connector. Remove another one first if you have it.</li>
                    <li>In a chat, press + and check that InstaDM is switched on under Connectors.</li>
                    <li>Claude in the app can't open files on your computer. Give it a Google Drive link, or use Claude Code.</li>
                  </> : <>
                    <li>If it says instadm already exists, run <code>claude mcp remove instadm</code> and start again.</li>
                    <li>If the login command is unknown, update Claude Code, or type <code>/mcp</code> in a session, choose instadm and log in there.</li>
                    <li>On a computer without a browser, use a key from Other apps.</li>
                  </>}
                </ul>
              </Disclosure>
            </div>
          )}
        </div>
      </Card>

      <Card as="section">
        <CardHeader title="Connected" description="Changes Claude makes are listed in Activity." />
        {!info ? !error && <div className="p-5"><Skeleton className="h-16" /></div> : links.length ? (
          <ul className="mt-3 divide-y border-t">
            {links.map((l) => (
              <li key={`${l.action}${l.id}`} className="flex items-center gap-4 px-5 py-4">
                <l.icon aria-hidden className="size-6 shrink-0 text-fg-2" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1"><span className="font-medium">{l.name}</span><Opens ids={l.brands} brands={brands} /></p>
                  <p className="mt-0.5 text-sm text-fg-2">{l.lastUsed ? `Last used ${timeAgo(l.lastUsed)}` : l.since ? `Added ${timeAgo(l.since)}, not used yet` : "Not used yet"}</p>
                </div>
                <Button size="sm" variant="secondary" aria-label={`Disconnect ${l.name}`} onPress={async () => {
                  if ((await confirm({ title: `Disconnect ${l.name}?`, body: `${l.gone} can't open InstaDM any more, straight away. Posts and auto-DMs stay as they are.`, action: "Disconnect", danger: true })) && (await send({ action: l.action, id: l.id }))) toast.success("Disconnected");
                }}>Disconnect</Button>
              </li>
            ))}
          </ul>
        ) : <EmptyState small title="Nothing connected yet" description="Follow the steps above. It shows up here by itself." />}
      </Card>

      <Card as="section">
        <CardHeader title="Things to ask" description="Claude shows you the brand, time and text before it posts anything." />
        <ul className="mt-3 divide-y border-t">
          {ASK.map((q) => <li key={q} className="flex items-center gap-3 py-2 ps-5 pe-3"><p className="min-w-0 flex-1">{q}</p><CopyButton value={q} size="xs" variant="tertiary" /></li>)}
        </ul>
      </Card>
    </>
  );
}

const Steps = ({ children }: { children: ReactNode }) => <ol className="flex max-w-2xl flex-col gap-6 [counter-reset:step]">{children}</ol>;
const Step = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => (
  <li className="flex gap-3.5 [counter-increment:step] before:grid before:size-6 before:shrink-0 before:place-items-center before:rounded-full before:bg-muted before:text-sm before:font-medium before:text-fg-2 before:content-[counter(step)]">
    <div className="flex min-w-0 flex-1 flex-col gap-3"><div><p className="font-medium">{title}</p>{text && <p className="mt-0.5 text-fg-2">{text}</p>}</div>{children}</div>
  </li>
);
const Command = ({ code }: { code: string }) => (
  <div className="flex items-start gap-2 rounded-md bg-sunken p-1.5 ps-3.5 ring-1 ring-line ring-inset"><code className="min-w-0 flex-1 py-1 font-mono text-sm wrap-anywhere">{code}</code><CopyButton value={code} size="xs" /></div>
);

/** Which brands a connection opens. */
function Opens({ ids, brands }: { ids: string[] | null; brands: ManagedAccount[] }) {
  if (!ids) return <span className="text-sm text-fg-2">Every brand</span>;
  const list = brands.filter((b) => ids.includes(b.id));
  return <span className="flex flex-wrap gap-x-3 gap-y-1">{list.map((b) => <span key={b.id} className="flex items-center gap-1.5 text-sm text-fg-2"><span className="-my-1 scale-75"><BrandMark brand={{ ...b, youtube: null }} size="sm" /></span>{brandLabel(b)}</span>)}</span>;
}

/** For apps that can't log in by themselves. */
function KeySetup({ brands, all, create }: { brands: ManagedAccount[]; all: boolean; create: (id: string | null) => Promise<{ key: string } | null> }) {
  const { confirm } = useStore();
  const [who, setWho] = useState(ALL);
  const [made, setMade] = useState<{ key: string; name: string } | null>(null);
  const [format, setFormat] = useState<"file" | "code">("file");
  const [busy, setBusy] = useState(false);
  const brand = brands.find((b) => b.id === who);
  const exists = brand ? Boolean(brand.claude?.active) : all;
  async function make() {
    if (exists && !(await confirm({ title: "Replace the key?", body: `${brand ? brandLabel(brand) : "“Every brand”"} already has a key. The old one stops working straight away, in every app that uses it.`, action: "Replace key" }))) return;
    setBusy(true);
    const r = await create(brand?.id ?? null);
    // Each brand gets its own name, so one app can hold several.
    const slug = brand && (brandLabel(brand).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || brand.id.slice(-6));
    if (r) setMade({ key: r.key, name: slug ? "instadm-" + slug : "instadm" });
    setBusy(false);
  }
  const code = made && (format === "code"
    ? `claude mcp add --transport http --scope user ${made.name} ${address} --header "Authorization: Bearer ${made.key}"`
    : JSON.stringify({ mcpServers: { [made.name]: { type: "http", url: address, headers: { Authorization: `Bearer ${made.key}` } } } }, null, 2));
  return (
    <Steps>
      <Step title="Make a key" text="A key works like a password: anyone who has it can act as you here.">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select aria-label="Brands the key opens" value={who} onChange={(k) => { setWho(k); setMade(null); }} options={[{ id: ALL, label: "Every brand" }, ...brands.map((b) => ({ id: b.id, label: brandLabel(b) }))]} />
          <Button isPending={busy} variant={exists ? "secondary" : "primary"} onPress={make}>{exists ? "Replace key" : "Make key"}</Button>
        </div>
      </Step>
      <Step title="Add it to your app" text={made ? undefined : "The setup text for your app appears here."}>
        {code && <>
          <Segmented label="Format" value={format} onChange={setFormat} options={[{ id: "file", label: "Settings file" }, { id: "code", label: "Claude Code command" }]} />
          <CodeBlock title="Shown only now, so copy it" code={code} />
          {format === "file" && <p className="text-sm text-fg-2">For Cursor, put it in <code>.cursor/mcp.json</code>. VS Code uses <code>servers</code> instead of <code>mcpServers</code>.</p>}
        </>}
      </Step>
    </Steps>
  );
}
