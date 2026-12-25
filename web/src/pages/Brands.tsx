import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { RiAddLine, RiClaudeLine, RiDeleteBinLine, RiEditLine, RiInstagramLine, RiMore2Fill, RiStackLine, RiUserLine, RiYoutubeLine, type RemixiconComponentType } from "@remixicon/react";
import { api, errorText } from "../api";
import { BRAND_COLORS, BrandMark } from "../components/Brand";
import { PageHeader } from "../components/common";
import { ConnectInstagram, showInstagramResult } from "../components/ConnectInstagram";
import { brandLabel, handle, timeAgo } from "../lib";
import { useStore } from "../store";
import { ConnectYouTube, takeSignInResult } from "../schedule/YouTube";
import type { AccountsData, ManagedAccount } from "../types";
import { Alert, Button, Card, CodeBlock, CopyButton, EmptyState, Input, Menu, MenuItem, MenuTrigger, Modal, Skeleton, Status, cx, toast } from "../ui";

type Send = <T>(body: { action: string } & Record<string, unknown>) => Promise<(AccountsData & T) | null>;
type Dialog = { kind: "brand"; brand?: ManagedAccount } | { kind: "instagram"; brand?: ManagedAccount; id?: string } | { kind: "youtube" | "login"; brand: ManagedAccount };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** Every brand: its Instagram and YouTube, and who can open it. */
export function Brands() {
  const { data, switchAccount, reload, go, confirm } = useStore();
  const [info, setInfo] = useState<AccountsData | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { owner } = data;
  const close = () => setDialog(null);

  useEffect(() => {
    showInstagramResult();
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
    const body = b.fromEnv ? "The token saved here is removed. The brand goes back to the token set in Vercel." : "Its auto-DMs and scheduled posts stop, YouTube is disconnected, and its login ends and Claude can't open it. Nothing already posted is touched.";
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
  const brands = info?.accounts ?? [];
  const shared = (b: ManagedAccount) => b.youtube && brands.find((x) => x.id !== b.id && x.youtube?.id === b.youtube!.id);

  return (
    <>
      <PageHeader
        title={owner ? "Brands" : "Your brand"}
        description={owner ? "One Instagram and one YouTube that post the same videos." : "The Instagram and YouTube you manage with this login."}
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
            <ul className="flex flex-col gap-4">
              {brands.map((b) => {
                const name = brandLabel(b), twin = shared(b), here = b.id === data.accountId;
                const claude = info.claude?.active || b.claude?.active || info.claudeApps.some((c) => !c.brands || c.brands.includes(b.id));
                const act: Record<string, () => void> = {
                  edit: () => setDialog({ kind: "brand", brand: b }), instagram: () => setDialog({ kind: "instagram", brand: b }), youtube: () => void disconnectYouTube(b), remove: () => void remove(b),
                };
                return (
                  <Card as="li" key={b.id} className="min-w-0">
                    <div className="flex items-center gap-3.5 p-4 sm:px-5">
                      <BrandMark brand={{ ...b, youtube: null }} size="lg" />
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate font-display text-lg font-semibold text-fg">{name}</h2>
                        <p className="flex flex-wrap items-center gap-x-3 text-sm text-fg-2">
                          {here && <Status tone="good">Managing now</Status>}
                          {b.paused && <Status tone="warn">Auto-DMs paused</Status>}
                          {!here && !b.paused && (b.instagram && b.youtube ? "Instagram and YouTube" : b.instagram ? "Instagram only" : b.youtube ? "YouTube only" : "Connect its accounts to start")}
                        </p>
                      </div>
                      <Button size="sm" variant="secondary" aria-label={`Open ${name}`} onPress={() => { go("schedule"); if (!here) switchAccount(b.id); }}>Open</Button>
                      {(owner || b.instagram || b.youtube) && <MenuTrigger>
                        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${name}`} />
                        <Menu onAction={(k) => act[k as string]?.()}>
                          {owner && <MenuItem id="edit" icon={RiEditLine}>Name and colour</MenuItem>}
                          {b.instagram && <MenuItem id="instagram" icon={RiInstagramLine}>Reconnect Instagram</MenuItem>}
                          {b.youtube && <MenuItem id="youtube" icon={RiYoutubeLine}>Disconnect YouTube</MenuItem>}
                          {owner && b.addedAt && <MenuItem id="remove" icon={RiDeleteBinLine} danger>Remove brand</MenuItem>}
                        </Menu>
                      </MenuTrigger>}
                    </div>

                    <ul className="grid gap-3 px-4 sm:grid-cols-2 sm:px-5" aria-label={`${name}'s accounts`}>
                      <Channel icon={RiInstagramLine} label="Instagram" value={b.instagram ? handle(b) || `Account …${b.id.slice(-4)}` : null} problem={b.instagram && !b.hasToken ? "Login ended" : undefined}
                        action={(!b.instagram || !b.hasToken) && <Button size="sm" variant="secondary" aria-label={`${b.instagram ? "Reconnect" : "Connect"} ${name}'s Instagram`} onPress={act.instagram}>{b.instagram ? "Reconnect" : "Connect"}</Button>} />
                      <Channel icon={RiYoutubeLine} label="YouTube" value={b.youtube?.title ?? null} note={twin ? `Also in ${brandLabel(twin)}` : undefined}
                        action={!b.youtube && <Button size="sm" variant="secondary" aria-label={`Connect ${name}'s YouTube`} onPress={() => setDialog({ kind: "youtube", brand: b })}>Connect</Button>} />
                    </ul>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-4 sm:px-5">
                      <Fact label="Next post" value={b.nextPost ? when(b.nextPost) : "None"} />
                      <Fact label="Scheduled" value={b.scheduled.toLocaleString()} />
                      <Fact label="Auto-DMs on" value={b.total ? `${b.active} of ${b.total}` : "None yet"} />
                      <Fact label="Links sent, 30 days" value={b.month.delivered.toLocaleString()} />
                    </dl>

                    {owner && (
                      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 border-t px-2 py-2 sm:px-3">
                        <Button size="sm" variant="tertiary" leadingIcon={RiUserLine} aria-label={`${b.hasLogin ? "Change" : "Create"} ${name}'s login`} onPress={() => setDialog({ kind: "login", brand: b })}>{b.hasLogin ? "Own login is on" : "Create a login"}</Button>
                        <Button size="sm" variant="tertiary" leadingIcon={RiClaudeLine} aria-label={claude ? `Claude can open ${name}. Manage` : `Connect Claude to ${name}`} onPress={() => go("claude")}>{claude ? "Claude is connected" : "Connect Claude"}</Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </ul>
          ) : <EmptyState icon={RiStackLine} title="Create your first brand" description="Name it after its topic, then connect its Instagram and YouTube." actions={owner && <Button onPress={() => setDialog({ kind: "brand" })}>New brand</Button>} />}
        </>
      )}
      {dialog?.kind === "brand" && <BrandDialog brand={dialog.brand} used={brands.map((b) => b.color ?? 0)} send={send} onClose={close} onSaved={() => void reload()} />}
      {dialog?.kind === "youtube" && <ConnectYouTube accountId={dialog.brand.id} name={brandLabel(dialog.brand)} ready={Boolean(info?.youtubeReady)} onClose={close} />}
      {dialog?.kind === "login" && <LoginDialog account={dialog.brand} onClose={close} send={send} />}
      {dialog?.kind === "instagram" && <ConnectInstagram brand={dialog.brand} id={dialog.id ?? ""} ready={Boolean(info?.instagramReady)} onClose={close} />}
    </>
  );
}

/** One account of a brand. Connected ones just say so; a button shows only when there's something to do. */
const Channel = ({ icon: Icon, label, value, note, problem, action }: { icon: RemixiconComponentType; label: string; value: string | null; note?: string; problem?: string; action: ReactNode }) => (
  <li className={cx("flex min-w-0 items-center gap-3 rounded-lg px-3.5 py-3", value ? "bg-sunken ring-1 ring-line ring-inset" : "border border-dashed border-line-strong")}>
    <Icon aria-hidden className={cx("size-6 shrink-0", value ? "text-fg" : "text-fg-3")} />
    <div className="min-w-0 flex-1">
      <p className={cx("truncate font-medium", !value && "text-fg-2")}>{value ?? label}</p>
      <p className="flex flex-wrap items-center gap-x-2.5 text-sm text-fg-2">{value ? <Status tone={problem ? "bad" : "good"}>{problem ?? "Connected"}</Status> : "Not connected"}{note && <span className="text-warn">{note}</span>}</p>
    </div>
    {action}
  </li>
);
const Fact = ({ label, value }: { label: string; value: string }) => <div className="min-w-0"><dt className="text-sm text-fg-2">{label}</dt><dd className="mt-0.5 font-medium tabular-nums">{value}</dd></div>;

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
