import { useState } from "react";
import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react";
import { CheckRow, PageHeader } from "../components/common";
import { accountLabel } from "../lib";
import { useStore } from "../store";
import type { Settings as BotSettings } from "../types";
import { Button, CopyButton, ReadOnly, Segmented, Switch, useTheme } from "../ui";

export function Settings() {
  const { data, change, go, logout } = useStore();
  const { theme, setTheme } = useTheme();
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
      <PageHeader title="Settings" description={`How InstaDM works for ${account ? accountLabel(account) : "this account"}, and how it looks for you.`} />
      <div className="max-w-4xl divide-y border-t">
        <Group title="Bot" text="Only for this account.">
          <Toggle title="Bot is running" text="Turn off to pause every auto-DM on this account. Comments made while it's paused get no reply." isDisabled={Boolean(saving) || !account} isSelected={!settings.paused} onChange={(on) => save({ paused: !on }, on ? "Bot is running" : "Bot paused")} />
          <Toggle title="Send links if the follow check fails" text="Rarely, Instagram can't say if someone follows you. On: send the links anyway. Off: ask them to follow again." isDisabled={Boolean(saving) || !account} isSelected={settings.sendResourceIfFollowCheckFails} onChange={(on) => save({ sendResourceIfFollowCheckFails: on }, "Saved")} />
        </Group>
        <Group title="Appearance" text="Saved on this device.">
          <Segmented label="Theme" value={theme} onChange={setTheme} options={[
            { id: "light", label: <Option icon={RiSunLine}>Light</Option> }, { id: "dark", label: <Option icon={RiMoonLine}>Dark</Option> }, { id: "system", label: <Option icon={RiComputerLine}>Auto</Option> }]} />
        </Group>
        <Group title="Connection" text="What InstaDM needs to hear from Instagram and reply.">
          <ul className="-my-3 divide-y">
            <CheckRow ok={status.token} title="Access token">{status.token ? (status.tokenType === "facebook" ? "Unified login token (EAA…)" : "Instagram login token (IGAA…)") : "Missing. Add it in Accounts."}</CheckRow>
            <CheckRow ok={status.appSecret} title="App secret">{status.appSecret ? "Webhooks are verified" : "APP_SECRET is missing in Vercel, so webhooks are rejected"}</CheckRow>
            <CheckRow ok={status.verifyToken} title="Verify token">{status.verifyToken ? "Set" : "VERIFY_TOKEN is missing in Vercel"}</CheckRow>
            <CheckRow ok={status.storage} title="Storage">{status.storage ? "Upstash Redis connected" : "Not connected, so changes aren't saved"}</CheckRow>
          </ul>
          <ReadOnly label="Webhook URL" value={webhook}><CopyButton value={webhook} size="xs" variant="tertiary" /></ReadOnly>
          <p className="text-sm text-fg-2">Paste it in Meta under Configure webhooks. Access tokens last about 60 days; make a new one in Meta, then update it in Accounts.</p>
          <Button size="sm" variant="secondary" className="self-start" onPress={() => go("accounts")}>{data.owner ? "Manage accounts" : "Update token"}</Button>
        </Group>
        <Group title="Session" text="You stay logged in for 7 days on this device."><Button variant="secondary" className="self-start" onPress={logout}>Log out</Button></Group>
      </div>
    </>
  );
}

const Group = ({ title, text, children }: { title: string; text: string; children: React.ReactNode }) => (
  <section className="grid gap-x-10 gap-y-4 py-8 md:grid-cols-[14rem_minmax(0,1fr)]">
    <div><h2 className="font-display text-lg font-semibold">{title}</h2><p className="mt-0.5 text-sm text-fg-2">{text}</p></div>
    <div className="flex min-w-0 flex-col gap-5">{children}</div>
  </section>
);
const Option = ({ icon: Icon, children }: { icon: typeof RiSunLine; children: string }) => <span className="flex items-center gap-1.5"><Icon aria-hidden className="size-4" />{children}</span>;

const Toggle = ({ title, text, ...props }: { title: string; text: string; isDisabled: boolean; isSelected: boolean; onChange: (on: boolean) => void }) => (
  <div className="flex items-start justify-between gap-6">
    <div className="min-w-0"><p className="font-medium text-fg">{title}</p><p className="mt-0.5 text-sm text-fg-2">{text}</p></div>
    <Switch aria-label={title} {...props} />
  </div>
);
