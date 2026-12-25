import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert, Button, Card, CardHeader, Chip, CodeBlock, CopyButton, Dialog, Disclosure, EmptyState, Input, Menu, MenuItem, MenuTrigger, Modal, PasswordField, Skeleton, toast } from "@windesign-ds/react";
import { RiAddLine, RiDeleteBinLine, RiGroupLine, RiKey2Line, RiLockPasswordLine, RiMore2Fill, RiYoutubeLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { AccountAvatar, Metric, PageHeader } from "../components/common";
import { accountLabel, num, plural, timeAgo } from "../lib";
import { useStore } from "../store";
import { ConnectYouTube, takeSignInResult } from "../schedule/YouTube";
import type { AccountsData, ManagedAccount } from "../types";

export function Accounts() {
  const { data, switchAccount, go, confirm } = useStore();
  const [info, setInfo] = useState<AccountsData | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<{ id: string } | null>(null);
  const [key, setKey] = useState("");
  const [loginFor, setLoginFor] = useState<ManagedAccount | null>(null);
  const [youtubeFor, setYoutubeFor] = useState<ManagedAccount | null>(null);
  const { owner } = data;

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

  async function send<T>(body: { action: string; id?: string }) {
    try {
      const r = await api<AccountsData & T>("/api/accounts", { body });
      setInfo(r);
      return r;
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
      return null;
    }
  }
  async function remove(a: ManagedAccount) {
    const body = a.fromEnv ? "The token saved here is removed. The account goes back to the token set in Vercel." : "Its auto-DMs stop working. They are kept, and come back if you add the account again.";
    if (!(await confirm({ title: `Remove ${accountLabel(a)}?`, body, action: "Remove", danger: true })) || !(await send({ action: "remove", id: a.id }))) return;
    toast.success("Account removed");
    switchAccount(a.id === data.accountId ? null : data.accountId);
  }
  async function disconnectYouTube(a: ManagedAccount) {
    if (!(await confirm({ title: `Disconnect ${a.youtube?.title}?`, body: "Videos still waiting to be uploaded won't go out. Anything already on YouTube stays there.", action: "Disconnect", danger: true }))) return;
    try {
      await api("/api/youtube", { body: { account: a.id } });
      toast.success("YouTube disconnected");
      await load();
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
    if (!(await confirm({ title: "Turn off Claude Code access?", body: "Its key stops working straight away.", action: "Turn off", danger: true }))) return;
    if (await send({ action: "revokeClaudeKey" })) {
      setKey("");
      toast.success("Access turned off");
    }
  }

  return (
    <>
      <PageHeader
        title={owner ? "Accounts" : "Account"}
        description={owner ? "Every Instagram account you manage. Each has its own reels, auto-DMs, settings and activity, and can have its own login." : "Your Instagram connection. This login opens only this account."}
        actions={owner && <Button leadingIcon={RiAddLine} onPress={() => setAdding({ id: "" })}>Add account</Button>}
      />
      {error && <Alert tone="danger" title="Couldn't load your accounts" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}
      {!info && !error && <Skeleton className="h-48" />}
      {info && (
        <>
          {info.unknown.map((u) => (
            <Alert key={u.id} tone="warning" title="Instagram is sending events for an account that isn't here" actions={<Button size="sm" onPress={() => setAdding({ id: u.id })}>Add this account</Button>}>
              Account ID {u.id}, last seen {timeAgo(u.lastSeen)}.
            </Alert>
          ))}
          {info.accounts.length ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {info.accounts.map((a) => (
                <Card as="li" key={a.id} className="flex flex-col gap-5 p-5">
                  <div className="flex items-center gap-3">
                    <AccountAvatar account={a} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-body-md-strong text-fg">{accountLabel(a)}</h2>
                      <p className="text-body-sm text-fg-secondary">{a.active} of {plural(a.total, "auto-DM")} on{a.paused ? " · paused" : ""}{owner && a.hasLogin ? " · own login" : ""}</p>
                    </div>
                    {owner && <MenuTrigger>
                      <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${accountLabel(a)}`} />
                      <Menu onAction={(k) => (k === "token" ? setAdding({ id: a.id }) : k === "login" ? setLoginFor(a) : void remove(a))}>
                        <MenuItem id="login" icon={RiLockPasswordLine}>{a.hasLogin ? "Change its login" : "Give it its own login"}</MenuItem>
                        <MenuItem id="token" icon={RiKey2Line}>Update token</MenuItem>
                        {a.addedAt && <MenuItem id="remove" icon={RiDeleteBinLine} variant="danger">Remove account</MenuItem>}
                      </Menu>
                    </MenuTrigger>}
                  </div>
                  {!a.hasToken && <Alert tone="danger" title="Needs a new access token" />}
                  <div className="flex items-center gap-2">
                    <RiYoutubeLine aria-hidden className="size-5 shrink-0 text-icon-secondary" />
                    <span className="min-w-0 flex-1 truncate text-body-sm text-fg-secondary">{a.youtube ? a.youtube.title : "YouTube not connected"}</span>
                    {a.youtube ? <Button size="xs" variant="tertiary" aria-label={`Disconnect YouTube from ${accountLabel(a)}`} onPress={() => disconnectYouTube(a)}>Disconnect</Button>
                      : <Button size="xs" variant="secondary" aria-label={`Connect YouTube to ${accountLabel(a)}`} onPress={() => setYoutubeFor(a)}>Connect</Button>}
                  </div>
                  <div className="mt-auto flex items-end justify-between border-t border-line pt-4">
                    <div className="flex gap-4" title="Last 30 days"><Metric value={num(a.month.comments)} label="comments" /><Metric value={num(a.month.delivered)} label="delivered" /></div>
                    {!owner ? <Button size="sm" variant="secondary" onPress={() => setAdding({ id: a.id })}>Update token</Button> : a.id === data.accountId ? <Chip color="lime">Managing now</Chip> : <Button size="sm" variant="secondary" onPress={() => { go("overview"); switchAccount(a.id); }}>Manage</Button>}
                  </div>
                </Card>
              ))}
            </ul>
          ) : <EmptyState variant="ruled" icon={RiGroupLine} title="No accounts yet" description="Add your first Instagram account to start." />}

          {info.claude && <Card as="section">
            <CardHeader title="Claude Code access" description="Let Claude Code set up auto-DMs, reply to comments and send DMs on every account here. It never sees your Instagram tokens."
              action={info.claude.active ? <Chip color="lime">On</Chip> : <Chip color="neutral">Off</Chip>} />
            <div className="flex flex-col gap-4 px-5 pt-4 pb-5">
              {key ? (
                <>
                  <CodeBlock wrap title="Run this once in a terminal. It's shown only now." code={`claude mcp add --transport http --scope user instadm ${location.origin}/api/mcp --header "Authorization: Bearer ${key}"`} />
                  <p className="text-body-sm text-fg-secondary">Then start a new Claude Code session and ask “list my InstaDM accounts”. Keep the key private: anyone who has it can act on these accounts.</p>
                </>
              ) : info.claude.active && <p className="text-body-sm text-fg-secondary">{info.claude.lastUsed ? `Last used ${timeAgo(info.claude.lastUsed)}.` : "Not used yet."}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant={info.claude.active ? "secondary" : "primary"} onPress={createKey}>{info.claude.active ? "Make a new key" : "Give Claude Code access"}</Button>
                {info.claude.active && <Button variant="tertiary" onPress={revokeKey}>Turn off access</Button>}
              </div>
            </div>
          </Card>}
        </>
      )}
      {youtubeFor && <ConnectYouTube accountId={youtubeFor.id} name={accountLabel(youtubeFor)} ready={Boolean(info?.youtubeReady)} onClose={() => setYoutubeFor(null)} />}
      {loginFor && <LoginDialog account={loginFor} onClose={() => setLoginFor(null)} send={send} />}
      {adding && <AccountDialog id={adding.id} onClose={() => setAdding(null)} />}
    </>
  );
}

function LoginDialog({ account, onClose, send }: { account: ManagedAccount; onClose: () => void; send: <T>(body: { action: string; id?: string }) => Promise<(AccountsData & T) | null> }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const name = accountLabel(account);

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
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Dialog
        title={`Login for ${name}`}
        description="It opens this account only: its reels, auto-DMs, activity and settings. Your own password still opens every account."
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
            <CodeBlock wrap title="Shown only now" code={`${location.origin}\nPassword: ${password}`} />
            <CopyButton value={`InstaDM login for ${name}\n${location.origin}\nPassword: ${password}`} label="Copy link and password" variant="secondary" className="self-start" />
            <p className="text-body-sm text-fg-secondary">Send this privately to whoever manages {name}. They log in on the same page, with this password.</p>
          </div>
        ) : (
          <p className="text-body-md text-fg-secondary">{account.hasLogin ? "This account has a login. A new password replaces the old one and logs out anyone using it." : "InstaDM makes a strong password for you to share. You can change it or turn it off at any time."}</p>
        )}
      </Dialog>
    </Modal>
  );
}

function AccountDialog({ id: startId, onClose }: { id: string; onClose: () => void }) {
  const { data, switchAccount } = useStore();
  const [token, setToken] = useState("");
  const [id, setId] = useState(startId);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ added: { id: string; username?: string } }>("/api/accounts", { body: { action: "add", token, id } });
      toast.success(`${r.added.username ? "@" + r.added.username : "Account"} saved`);
      onClose();
      switchAccount(r.added.id);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()}>
      <Dialog title={startId ? "Connect with a token" : "Add an account"} description="Paste the access token from your Meta app. The account is recognised automatically."
        footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button type="submit" form="account-form" isPending={busy}>Save account</Button></>}>
        <form id="account-form" method="post" onSubmit={save} className="flex flex-col gap-4">
          {error && <Alert tone="danger" title="Couldn't save the account" announce="assertive">{error}</Alert>}
          <PasswordField label="Access token" name="token" autoComplete="off" placeholder="IGAA… or EAA…" isRequired autoFocus value={token} onChange={setToken} />
          {data.owner && <Input label="Account ID" name="accountId" inputMode="numeric" autoComplete="off" placeholder="1784…" hint="The long number under the username in Meta's token window." value={id} onChange={setId} />}
          <Disclosure title="Where do I get the token?" className="border-b-0">
            <ol className="flex list-decimal flex-col gap-2 ps-5 text-body-md text-fg-secondary">
              <li>Make sure the account is Professional (Creator or Business).</li>
              <li>In your Meta app, open App roles and add it as an Instagram Tester. Its owner accepts in Instagram under Settings → Website permissions.</li>
              <li>On the Instagram API setup page, choose Add account, log in as that account and allow everything, including publishing content (needed for scheduled posts).</li>
              <li>Choose Generate token, then paste the token and the number here.</li>
            </ol>
          </Disclosure>
        </form>
      </Dialog>
    </Modal>
  );
}
