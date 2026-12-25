import { useState } from "react";
import { AccentPicker, Button, Card, CardHeader, CopyButton, Input, Switch, useTheme } from "@windesign-ds/react";
import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";
import { CheckRow, PageHeader, Segmented } from "../components/common";
import { accountLabel } from "../lib";
import { useStore } from "../store";
import type { Settings as BotSettings } from "../types";

export function Settings() {
  const { data, change, go, logout } = useStore();
  const { theme, setTheme, brand, setBrand } = useTheme();
  const [saving, setSaving] = useState<Partial<BotSettings> | null>(null);
  const settings = { ...data.settings, ...saving };
  const { status } = data;
  const account = data.accounts.find((a) => a.id === data.accountId);
  const webhook = location.origin + "/api/webhook";

  async function save(patch: Partial<BotSettings>, message: string) {
    setSaving(patch);
    await change({ action: "saveSettings", settings: patch }, message);
    setSaving(null);
  }

  return (
    <>
      <PageHeader title="Settings" description={`Switches for ${account ? accountLabel(account) : "this account"}, your connection, and how InstaDM looks.`} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card as="section">
          <CardHeader title="Bot" />
          <div className="flex flex-col divide-y divide-line px-5 pt-4 pb-5">
            <Toggle title="Bot is running" text="Turn off to pause every auto-DM on this account. Comments made while paused are ignored." isDisabled={Boolean(saving) || !account} isSelected={!settings.paused} onChange={(on) => save({ paused: !on }, on ? "Bot is running" : "Bot paused")} />
            <Toggle title="Send links if the follow check fails" text="Rarely, Instagram can't say if someone follows you. On: send the links anyway. Off: ask them to follow again." isDisabled={Boolean(saving) || !account} isSelected={settings.sendResourceIfFollowCheckFails} onChange={(on) => save({ sendResourceIfFollowCheckFails: on }, "Saved")} />
          </div>
        </Card>
        <Card as="section">
          <CardHeader title="Appearance" description="Saved on this device." />
          <div className="flex flex-col gap-5 px-5 pt-4 pb-5">
            <Row label="Theme">
              <Segmented label="Theme" value={theme} onChange={(t) => setTheme(t)} options={[
                { id: "light", label: <Option icon={RiSunLine}>Light</Option> }, { id: "dark", label: <Option icon={RiMoonLine}>Dark</Option> }, { id: "system", label: <Option icon={RiComputerLine}>Auto</Option> }]} />
            </Row>
            <Row label="Style"><Segmented label="Style" value={brand} onChange={(b) => setBrand(b)} options={[{ id: "windesign", label: "Editorial" }, { id: "moon", label: "Moon" }, { id: "glass", label: "Glass" }]} /></Row>
            <Row label="Accent colour"><AccentPicker aria-label="Accent colour" /></Row>
          </div>
        </Card>
        <Card as="section">
          <CardHeader title="Connection" action={<Button size="sm" variant="secondary" onPress={() => go("accounts")}>{data.owner ? "Manage accounts" : "Update token"}</Button>} />
          <div className="px-5 pt-4 pb-5">
            <ul>
              <CheckRow ok={status.token} title="Access token">{status.token ? (status.tokenType === "facebook" ? "Unified login token (EAA…)" : "Instagram login token (IGAA…)") : "Missing. Add it in Accounts."}</CheckRow>
              <CheckRow ok={status.appSecret} title="App secret">{status.appSecret ? "Webhooks are verified" : "APP_SECRET is missing in Vercel, so webhooks are rejected"}</CheckRow>
              <CheckRow ok={status.verifyToken} title="Verify token">{status.verifyToken ? "Set" : "VERIFY_TOKEN is missing in Vercel"}</CheckRow>
              <CheckRow ok={status.storage} title="Storage">{status.storage ? "Upstash Redis connected" : "Not connected, so changes aren't saved"}</CheckRow>
            </ul>
            <div className="mt-3 flex items-end gap-2">
              <Input label="Webhook URL" isReadOnly value={webhook} className="min-w-0 flex-1" />
              <CopyButton value={webhook} variant="secondary" />
            </div>
            <p className="mt-3 text-body-sm text-fg-secondary">Paste it in Meta under Configure webhooks. Access tokens last about 60 days; make a new one in Meta, then update it in Accounts.</p>
          </div>
        </Card>
        <Card as="section" className="pb-4"><CardHeader title="Session" description="You stay logged in for 7 days on this device." action={<Button size="sm" variant="secondary" onPress={logout}>Log out</Button>} /></Card>
      </div>
    </>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-body-md-strong text-fg">{label}</span>{children}</div>
);
const Option = ({ icon: Icon, children }: { icon: typeof RiSunLine; children: string }) => <span className="flex items-center gap-1.5"><Icon aria-hidden className="size-4" />{children}</span>;

const Toggle = ({ title, text, ...props }: { title: string; text: string; isDisabled: boolean; isSelected: boolean; onChange: (on: boolean) => void }) => (
  <div className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0">
    <div className="min-w-0"><p className="text-body-md-strong text-fg">{title}</p><p className="mt-0.5 text-body-sm text-fg-secondary">{text}</p></div>
    <Switch aria-label={title} {...props} />
  </div>
);
