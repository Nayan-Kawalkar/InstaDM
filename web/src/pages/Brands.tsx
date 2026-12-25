import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { RiAddLine, RiDeleteBinLine, RiEditLine, RiInstagramLine, RiMore2Fill, RiSparkling2Line, RiStackLine, RiUserLine, RiYoutubeLine, type RemixiconComponentType } from "@remixicon/react";
import { api, errorText } from "../api";
import { BRAND_COLORS, BrandMark } from "../components/Brand";
import { PageHeader } from "../components/common";
import { brandLabel, handle, plural, timeAgo } from "../lib";
import { useStore } from "../store";
import { ConnectYouTube, takeSignInResult } from "../schedule/YouTube";
import type { AccountsData, ManagedAccount } from "../types";
import { Alert, Badge, Button, Card, CardHeader, CodeBlock, CopyButton, Disclosure, EmptyState, Input, Menu, MenuItem, MenuTrigger, Modal, PasswordField, Skeleton, Status, cx, toast } from "../ui";

type Send = <T>(body: { action: string } & Record<string, unknown>) => Promise<(AccountsData & T) | null>;
type Dialog = { kind: "brand"; brand?: ManagedAccount } | { kind: "instagram"; brand?: ManagedAccount; id?: string } | { kind: "youtube" | "login" | "claude"; brand: ManagedAccount };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const claudeCommand = (key: string, name: string) => `claude mcp add --transport http --scope user ${name} ${location.origin}/api/mcp --header "Authorization: Bearer ${key}"`;

/** Every brand: its Instagram and YouTube, and who can open it. */
export function Brands() {
  const { data, switchAccount, reload, go, confirm } = useStore();
  const [info, setInfo] = useState<AccountsData | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [key, setKey] = useState("");
  const { owner } = data;
  const close = () => setDialog(null);

  useEffect(() => {
    const r = takeSignInResult();
    if (r?.ok) toast.success("YouTube connected", { description: "You can now schedule videos for it." });
    else if (r) toast.error("YouTube isn't connected", { description: r.error });
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      setInfo(await api<AccountsData>("/api/accounts"));
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const send: Send = async <T,>(body: { action: string } & Record<string, unknown>) => {
    try {
      const r = await api<AccountsData & T>("/api/accounts", { body });
      setInfo(r);
      return r;
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
      return null;
    }
  };
  async function remove(b: ManagedAccount) {
    const body = b.fromEnv ? "The token saved here is removed. The brand goes back to the token set in Vercel." : "Its auto-DMs and scheduled posts stop, YouTube is disconnected, and its login and Claude access end. Nothing already posted is touched.";
    if (!(await confirm({ title: `Remove ${brandLabel(b)}?`, body, action: "Remove", danger: true })) || !(await send({ action: "remove", id: b.id }))) return;
    toast.success("Brand removed");
    switchAccount(b.id === data.accountId ? null : data.accountId);
  }
  async function disconnectYouTube(b: ManagedAccount) {
    if (!(await confirm({ title: `Disconnect ${b.youtube?.title}?`, body: "Videos still waiting to be uploaded won't go out. Anything already on YouTube stays there.", action: "Disconnect", danger: true }))) return;
    try {
      await api("/api/youtube", { body: { account: b.id } });
      toast.success("YouTube disconnected");
      await Promise.all([load(), reload()]);
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
    }
  }
  async function createKey() {
    if (info?.claude?.active && !(await confirm({ title: "Make a new key?", body: "The old key stops working straight away.", action: "Make new key" }))) return;
    const r = await send<{ key: string }>({ action: "createClaudeKey" });
    if (r) setKey(r.key);
  }
  async function revokeKey() {
    if (!(await confirm({ title: "Turn off this key?", body: "It stops working straight away. Each brand's own Claude access stays as it is.", action: "Turn off", danger: true }))) return;
    if (await send({ action: "revokeClaudeKey" })) {
      setKey("");
      toast.success("Access turned off");
    }
  }

  const brands = info?.accounts ?? [];
  const shared = (b: ManagedAccount) => b.youtube && brands.find((x) => x.id !== b.id && x.youtube?.id === b.youtube!.id);

  return (
    <>
      <PageHeader
        title={owner ? "Brands" : "Your brand"}
        description={owner ? "A brand is one Instagram and one YouTube that post the same videos. Each has its own schedule, auto-DMs and login." : "The Instagram and YouTube you manage with this login."}
        actions={owner && <Button leadingIcon={RiAddLine} onPress={() => setDialog({ kind: "brand" })}>New brand</Button>}
      />
      {error && <Alert tone="danger" title="Couldn't load your brands" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}
      {!info && !error && <Skeleton className="h-72" />}
      {info && (
        <>
          {info.unknown.map((u) => (
            <Alert key={u.id} tone="warning" title="Instagram is sending events for an account that isn't here" actions={<Button size="sm" onPress={() => setDialog({ kind: "instagram", id: u.id })}>Add this account</Button>}>
              Account ID {u.id}, last seen {timeAgo(u.lastSeen)}.
            </Alert>
          ))}
          {brands.length ? (
            <ul className={cx("grid grid-cols-1 gap-4", owner ? "lg:grid-cols-2" : "max-w-xl")}>
              {brands.map((b) => {
                const name = brandLabel(b), twin = shared(b), here = b.id === data.accountId;
                return (
                  <Card as="li" key={b.id} className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-3 p-5">
                      <BrandMark brand={{ ...b, youtube: null }} size="lg" />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate font-display text-lg font-semibold text-fg">{name}</h2>
                        <p className="truncate text-sm text-fg-2">{b.nextPost ? `${b.scheduled} scheduled, next ${when(b.nextPost)}` : "Nothing scheduled"}</p>
                      </div>
                      {owner && <MenuTrigger>
                        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${name}`} />
                        <Menu onAction={(k) => (k === "edit" ? setDialog({ kind: "brand", brand: b }) : void remove(b))}>
                          <MenuItem id="edit" icon={RiEditLine}>Name and colour</MenuItem>
                          {b.addedAt && <MenuItem id="remove" icon={RiDeleteBinLine} danger>Remove brand</MenuItem>}
                        </Menu>
                      </MenuTrigger>}
                    </div>
                    <ul className="divide-y border-t px-5">
                      <Line icon={RiInstagramLine} label="Instagram" value={!b.instagram ? "Not connected" : !b.hasToken ? `${handle(b)} needs a new token`.trim() : handle(b) || `Account …${b.id.slice(-4)}`} bad={b.instagram && !b.hasToken}
                        action={<Button size="xs" variant={b.instagram ? "tertiary" : "secondary"} aria-label={b.instagram ? `Update ${name}'s Instagram token` : `Connect Instagram to ${name}`} onPress={() => setDialog({ kind: "instagram", brand: b })}>{b.instagram ? "Update token" : "Connect"}</Button>} />
                      <Line icon={RiYoutubeLine} label="YouTube" value={b.youtube ? b.youtube.title : "Not connected"} note={twin ? `Also used by ${brandLabel(twin)}` : undefined}
                        action={b.youtube ? <Button size="xs" variant="tertiary" aria-label={`Disconnect YouTube from ${name}`} onPress={() => disconnectYouTube(b)}>Disconnect</Button> : <Button size="xs" variant="secondary" aria-label={`Connect YouTube to ${name}`} onPress={() => setDialog({ kind: "youtube", brand: b })}>Connect</Button>} />
                      {owner && <Line icon={RiUserLine} label="Own login" value={b.hasLogin ? "On, opens only this brand" : "Off"}
                        action={<Button size="xs" variant="tertiary" aria-label={`${b.hasLogin ? "Change" : "Create"} ${name}'s login`} onPress={() => setDialog({ kind: "login", brand: b })}>{b.hasLogin ? "Change" : "Create"}</Button>} />}
                      {owner && <Line icon={RiSparkling2Line} label="Own Claude" value={!b.claude?.active ? "Off" : b.claude.lastUsed ? `On, last used ${timeAgo(b.claude.lastUsed)}` : "On, not used yet"}
                        action={<Button size="xs" variant="tertiary" aria-label={`${b.claude?.active ? "Change" : "Connect"} ${name}'s Claude`} onPress={() => setDialog({ kind: "claude", brand: b })}>{b.claude?.active ? "Change" : "Connect"}</Button>} />}
                    </ul>
                    <div className="mt-auto flex items-center justify-between gap-3 border-t px-5 py-4">
                      <p className="text-sm text-fg-2">{b.active} of {plural(b.total, "auto-DM")} on{b.paused ? ", paused" : ""}</p>
                      {here ? <Status tone="good">Managing now</Status> : <Button size="sm" onPress={() => { go("schedule"); switchAccount(b.id); }}>Open brand</Button>}
                    </div>
                  </Card>
                );
              })}
            </ul>
          ) : <EmptyState icon={RiStackLine} title="Create your first brand" description="Name it after its topic, then connect its Instagram and YouTube." actions={owner && <Button onPress={() => setDialog({ kind: "brand" })}>New brand</Button>} />}

          {info.claude && brands.length > 0 && <Card as="section">
            <CardHeader title="Claude for every brand" description="One key that opens all your brands, for your own Claude. To give a different Claude account just one brand, use “Own Claude” on its card."
              action={info.claude.active ? <Badge tone="good">On</Badge> : <Badge>Off</Badge>} />
            <div className="flex flex-col gap-4 px-5 pt-4 pb-5">
              {key ? <ClaudeSetup command={claudeCommand(key, "instadm")} /> : info.claude.active && <p className="text-sm text-fg-2">{info.claude.lastUsed ? `Last used ${timeAgo(info.claude.lastUsed)}.` : "Not used yet."}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onPress={createKey}>{info.claude.active ? "Make a new key" : "Give Claude Code access"}</Button>
                {info.claude.active && <Button variant="tertiary" onPress={revokeKey}>Turn off</Button>}
              </div>
            </div>
          </Card>}
        </>
      )}
      {dialog?.kind === "brand" && <BrandDialog brand={dialog.brand} used={brands.map((b) => b.color ?? 0)} send={send} onClose={close} onSaved={() => void reload()} />}
      {dialog?.kind === "youtube" && <ConnectYouTube accountId={dialog.brand.id} name={brandLabel(dialog.brand)} ready={Boolean(info?.youtubeReady)} onClose={close} />}
      {dialog?.kind === "login" && <LoginDialog account={dialog.brand} onClose={close} send={send} />}
      {dialog?.kind === "claude" && <ClaudeDialog brand={dialog.brand} onClose={close} send={send} />}
      {dialog?.kind === "instagram" && <InstagramDialog brand={dialog.brand} id={dialog.id ?? ""} onClose={close} />}
    </>
  );
}

const Line = ({ icon: Icon, label, value, note, bad, action }: { icon: RemixiconComponentType; label: string; value: string; note?: string; bad?: boolean; action: ReactNode }) => (
  <li className="flex items-center gap-3 py-3">
    <Icon aria-hidden className="size-5 shrink-0 text-fg-2" />
    <div className="min-w-0 flex-1"><p className="text-xs text-fg-2">{label}</p><p className={cx("truncate text-base", bad ? "text-bad" : "text-fg")}>{value}</p>{note && <p className="text-xs text-warn">{note}</p>}</div>
    {action}
  </li>
);

const ClaudeSetup = ({ command }: { command: string }) => (
  <>
    <CodeBlock title="Run this once in a terminal. It's shown only now." code={command} />
    <p className="text-sm text-fg-2">Then start a new Claude Code session and ask “list my InstaDM accounts”. Keep the key private: anyone who has it can act as you here.</p>
  </>
);

function BrandDialog({ brand, used, send, onClose, onSaved }: { brand?: ManagedAccount; used: number[]; send: Send; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(brand?.brand ?? "");
  const [color, setColor] = useState(brand?.brand ? (brand.color ?? 0) : Math.max(0, BRAND_COLORS.findIndex((_, i) => !used.includes(i))));
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    if (!(await send({ action: "saveBrand", id: brand?.id, name, color }))) return setBusy(false);
    toast.success(brand ? "Brand saved" : `${name.trim()} created`, brand ? undefined : { description: "Now connect its Instagram and YouTube." });
    onSaved();
    onClose();
  }
  return (
    <Modal title={brand ? "Name and colour" : "New brand"} description={brand ? undefined : "One topic, with its own Instagram and YouTube."} onClose={onClose}
      footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button type="submit" form="brand-form" isPending={busy} isDisabled={!name.trim()}>{brand ? "Save" : "Create brand"}</Button></>}>
      <form id="brand-form" onSubmit={save} className="flex flex-col gap-5">
        <Input label="Brand name" maxLength={40} autoFocus placeholder="AI Automation" value={name} onChange={setName} />
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Colour</legend>
          <div className="flex flex-wrap gap-3">
            {BRAND_COLORS.map(([label, value], i) => (
              <label key={value} title={label} className="cursor-pointer">
                <input type="radio" name="color" className="peer sr-only" checked={color === i} onChange={() => setColor(i)} aria-label={label} />
                <span aria-hidden style={{ background: value }} className="block size-8 rounded-full ring-offset-2 ring-offset-raised peer-checked:ring-2 peer-checked:ring-fg peer-focus-visible:ring-4 peer-focus-visible:ring-accent" />
              </label>
            ))}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}

function ClaudeDialog({ brand, onClose, send }: { brand: ManagedAccount; onClose: () => void; send: Send }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const name = brandLabel(brand), on = Boolean(brand.claude?.active);
  // Each brand gets its own name in Claude Code, so one computer can hold several.
  const server = `instadm-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || brand.id.slice(-6)}`;
  async function create() {
    setBusy(true);
    const r = await send<{ key: string }>({ action: "createClaudeKey", id: brand.id });
    if (r) setKey(r.key);
    setBusy(false);
  }
  async function turnOff() {
    setBusy(true);
    if (await send({ action: "revokeClaudeKey", id: brand.id })) {
      toast.success(`Claude can't open ${name} any more`);
      onClose();
    } else setBusy(false);
  }
  return (
    <Modal wide onClose={onClose} title={`Claude for ${name}`} description="A key for one Claude account. It opens this brand and can't see your others."
      footer={key ? <Button onPress={onClose}>Done</Button> : <>
        {on && <Button variant="tertiary" className="me-auto" isDisabled={busy} onPress={turnOff}>Turn off</Button>}
        <Button variant="secondary" onPress={onClose}>Cancel</Button>
        <Button isPending={busy} onPress={create}>{on ? "Make a new key" : "Create key"}</Button>
      </>}>
      {key ? <div className="flex flex-col gap-4"><ClaudeSetup command={claudeCommand(key, server)} /></div>
        : <p className="text-base text-fg-2">{on ? "This brand already has a key. A new one replaces it, and the old one stops working straight away." : "Run the command it gives you on the computer where that Claude account is signed in. Claude can then manage this brand's schedule, auto-DMs, comments and messages."}</p>}
    </Modal>
  );
}

function LoginDialog({ account, onClose, send }: { account: ManagedAccount; onClose: () => void; send: Send }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const name = brandLabel(account);

  async function create() {
    setBusy(true);
    const r = await send<{ password: string }>({ action: "createLogin", id: account.id });
    if (r) setPassword(r.password);
    setBusy(false);
  }
  async function turnOff() {
    setBusy(true);
    if (await send({ action: "deleteLogin", id: account.id })) {
      toast.success(`${name}'s login is off`);
      onClose();
    } else setBusy(false);
  }

  return (
    <Modal wide onClose={onClose} title={`Login for ${name}`}
        description="It opens this brand only: its Instagram, YouTube, schedule and auto-DMs. Your own password still opens every brand."
        footer={
          password ? <Button onPress={onClose}>Done</Button> : (
            <>
              {account.hasLogin && <Button variant="tertiary" className="me-auto" isDisabled={busy} onPress={turnOff}>Turn off login</Button>}
              <Button variant="secondary" onPress={onClose}>Cancel</Button>
              <Button isPending={busy} onPress={create}>{account.hasLogin ? "Make a new password" : "Create login"}</Button>
            </>
          )
        }
      >
        {password ? (
          <div className="flex flex-col gap-4">
            <CodeBlock title="Shown only now" code={`${location.origin}\nPassword: ${password}`} />
            <CopyButton value={`InstaDM login for ${name}\n${location.origin}\nPassword: ${password}`} label="Copy link and password" variant="secondary" className="self-start" />
            <p className="text-sm text-fg-2">Send this privately to whoever manages {name}. They log in on the same page with this password, on any phone or computer.</p>
          </div>
        ) : (
          <p className="text-base text-fg-2">{account.hasLogin ? "This brand has a login. A new password replaces the old one and logs out anyone using it." : "InstaDM makes a strong password for you to share. You can change it or turn it off at any time."}</p>
        )}
    </Modal>
  );
}

function InstagramDialog({ brand, id: startId, onClose }: { brand?: ManagedAccount; id: string; onClose: () => void }) {
  const { switchAccount } = useStore();
  const [token, setToken] = useState("");
  const [id, setId] = useState(startId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ added: { id: string; username?: string } }>("/api/accounts", { body: { action: "add", token, id, brand: brand?.id } });
      toast.success(`${r.added.username ? "@" + r.added.username : "Account"} saved`);
      onClose();
      switchAccount(r.added.id);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal wide onClose={onClose} title={brand ? `${brand.instagram ? "New Instagram token" : "Connect Instagram"} for ${brandLabel(brand)}` : "Connect with a token"} description="Paste the access token from your Meta app. The account is recognised automatically."
        footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button type="submit" form="account-form" isPending={busy}>Save</Button></>}>
        <form id="account-form" method="post" onSubmit={save} className="flex flex-col gap-4">
          {error && <Alert tone="danger" title="Couldn't connect Instagram" announce="assertive">{error}</Alert>}
          <PasswordField label="Access token" name="token" autoComplete="off" placeholder="IGAA… or EAA…" isRequired autoFocus value={token} onChange={setToken} />
          {!brand?.instagram && <Input label="Account ID" name="accountId" inputMode="numeric" autoComplete="off" placeholder="1784…" hint="The long number under the username in Meta's token window. Only needed if InstaDM asks for it." value={id} onChange={setId} />}
          <Disclosure title="Where do I get the token?">
            <ol className="flex list-decimal flex-col gap-2 ps-5 text-fg-2">
              <li>Make sure the account is Professional (Creator or Business).</li>
              <li>In your Meta app, open App roles and add it as an Instagram Tester. Its owner accepts in Instagram under Settings → Website permissions.</li>
              <li>On the Instagram API setup page, choose Add account, log in as that account and allow everything, including publishing content (for scheduled posts) and insights (for views, shares and saves).</li>
              <li>Choose Generate token, then paste the token and the number here.</li>
            </ol>
          </Disclosure>
        </form>
    </Modal>
  );
}
