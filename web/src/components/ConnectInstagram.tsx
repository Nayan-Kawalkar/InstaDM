import { useState, type FormEvent } from "react";
import { api, errorText } from "../api";
import { brandLabel } from "../lib";
import { useStore } from "../store";
import type { ManagedAccount } from "../types";
import { Alert, Button, CopyButton, Disclosure, Input, Modal, PasswordField, ReadOnly, toast } from "../ui";

const FAILED: Record<string, string> = {
  expired: "The login took too long or was opened in another browser. Try again.",
  cancelled: "The login was cancelled.",
  permission: "Leave every permission switched on at Meta's page, then try again.",
  different: "You logged in to a different Instagram account than this brand uses. Log in to the brand's own account, or make a new brand for the other one.",
  taken: "That Instagram account already belongs to another brand.",
  several: "You shared more than one new Instagram account. Connect again and choose only this brand's account.",
  noaccount: "No Instagram account was shared. Connect again and choose this brand's Professional account.",
  nobrand: "That brand was removed.",
  secret: "The Meta app ID or secret is wrong. Check META_APP_ID and META_APP_SECRET in Vercel, then redeploy.",
  failed: "Instagram didn't complete the login. Make sure the account is Professional and was accepted as a tester of your Meta app, then try again.",
  error: "InstaDM couldn't finish connecting. Try again in a minute.",
};
/** Shows what Meta's login ended with, read once from the address bar. */
export function showInstagramResult() {
  const url = new URL(location.href);
  const result = url.searchParams.get("instagram");
  if (!result) return;
  url.searchParams.delete("instagram");
  history.replaceState(null, "", url);
  if (result === "connected") toast.success("Instagram connected", { description: "Its comments and DMs now reach InstaDM." });
  else if (result === "noevents") toast.show("Instagram connected, but auto-DMs may not work yet", { description: "Instagram didn't switch on comment and DM events. Check the webhook in your Meta app, then connect again." });
  else toast.error("Instagram isn't connected", { description: FAILED[result] ?? FAILED.failed });
}

/** Log in at Meta, or paste a token. */
export function ConnectInstagram({ brand, id, ready, onClose }: { brand?: ManagedAccount; id: string; ready: boolean; onClose: () => void }) {
  const [paste, setPaste] = useState(!brand || !ready);
  if (paste || !brand) return <TokenDialog brand={brand} id={id} onClose={onClose} onBack={brand && ready ? () => setPaste(false) : undefined} />;
  return (
    <Modal wide onClose={onClose} title={`${brand.instagram ? "Reconnect" : "Connect"} Instagram ${brand.instagram ? "for" : "to"} ${brandLabel(brand)}`} description="Log in at Meta and allow access. InstaDM never sees the password."
      footer={<>
        <Button variant="tertiary" className="me-auto" onPress={() => setPaste(true)}>Use a token</Button>
        <Button variant="secondary" onPress={onClose}>Cancel</Button>
        <Button onPress={() => location.assign(`/api/accounts?instagram=${encodeURIComponent(brand.id)}`)}>Continue</Button>
      </>}>
      <ol className="flex list-decimal flex-col gap-2 ps-5 text-base text-fg-2">
        <li>Log in with Instagram, or with the Facebook account that manages it.</li>
        <li>Choose only {brand.username ? `@${brand.username}` : "this brand's Instagram account"}. It must be Professional (Creator or Business).</li>
        <li>Leave every permission on and finish.</li>
      </ol>
    </Modal>
  );
}

function SetUpLogin() {
  const redirect = `${location.origin}/api/accounts`;
  return (
    <Disclosure title="Log in with Instagram instead of pasting tokens">
      <div className="flex flex-col gap-3 text-fg-2">
        <p>Set this up once in your Meta app, for all brands.</p>
        <ol className="flex list-decimal flex-col gap-2 ps-5">
          <li>Open Use cases → Instagram → API setup with Unified login. Under Configure your app, register this redirect address:</li>
        </ol>
        <ReadOnly label="Redirect address" value={redirect}><CopyButton value={redirect} size="xs" /></ReadOnly>
        <ol start={2} className="flex list-decimal flex-col gap-2 ps-5">
          <li>In Vercel → Settings → Environment Variables, add META_APP_ID and META_APP_SECRET (App settings → Basic) and META_CONFIG_ID (the Configuration ID on the Unified login page).</li>
          <li>Redeploy.</li>
        </ol>
      </div>
    </Disclosure>
  );
}

function TokenDialog({ brand, id: startId, onClose, onBack }: { brand?: ManagedAccount; id: string; onClose: () => void; onBack?: () => void }) {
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
        footer={<><Button variant="secondary" onPress={onBack ?? onClose}>{onBack ? "Back" : "Cancel"}</Button><Button type="submit" form="account-form" isPending={busy}>Save</Button></>}>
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
          {data.owner && !onBack && <SetUpLogin />}
        </form>
    </Modal>
  );
}
