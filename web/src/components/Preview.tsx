import type { ReactNode } from "react";
import { flowOf } from "../lib";
import { useStore } from "../store";
import { AccountAvatar } from "./common";
import type { Automation } from "../types";

const USER = "friend";
const fill = (t: string) => t.replaceAll("{username}", USER);

/** What someone sees on Instagram, from their comment to the links. */
export function Preview({ d, word }: { d: Automation; word: string }) {
  const { data } = useStore();
  const flow = flowOf(d);
  const links = d.delivery.resources.filter((r) => r.url.trim());
  const asButtons = d.delivery.style === "buttons" && links.length >= 1 && links.length <= 3;
  const keyword = d.trigger.keywords[0] ?? (word.trim() || (d.trigger.anyComment ? "🔥🔥" : "…"));
  const reply = d.publicReplies.find((r) => r.trim());
  const plain = [fill(d.delivery.message), ...links.map((r) => (r.title ? `🔗 ${r.title}\n${r.url}` : r.url))].filter(Boolean).join("\n\n");
  return (
    <div className="overflow-hidden rounded-xl border bg-surface">
      <div className="flex items-center gap-2.5 border-b px-4 py-3">
        <AccountAvatar account={data.accounts.find((a) => a.id === data.accountId)} size="sm" />
        <span className="min-w-0 flex-1 truncate font-medium">{data.account.ok ? "@" + data.account.username : "Your account"}</span>
        <span className="text-xs text-fg-2">Preview</span>
      </div>
      <div className="flex flex-col gap-2 p-4">
        <Label>On the reel</Label>
        <div className="rounded-lg bg-sunken p-3 wrap-anywhere">
          <p><strong className="font-medium">{USER}</strong> {keyword}</p>
          {reply && <p className="mt-1.5 ps-4"><strong className="font-medium">you</strong> {fill(reply)}</p>}
        </div>
        <Label>In their DMs</Label>
        {flow !== "instant" && <Ask text={fill(d.opener.text)} button={d.opener.button} />}
        {flow === "followers" && <><Label>If not following</Label><Ask text={fill(d.followPrompt.text)} button={d.followPrompt.button} /><Label>Once following</Label></>}
        {asButtons ? <Bubble buttons={links.map((r) => r.title || "Open link")}>{fill(d.delivery.message) || "Here you go 👇"}</Bubble> : <Bubble>{plain || "🙌"}</Bubble>}
      </div>
    </div>
  );
}

const Label = ({ children }: { children: string }) => <p className="mt-3 text-center text-xs text-fg-2 first:mt-0">{children}</p>;

const Bubble = ({ children, buttons = [] }: { children: ReactNode; buttons?: string[] }) => (
  <div className="max-w-60 self-start overflow-hidden rounded-2xl rounded-bl-md bg-muted">
    <p className="px-3.5 py-2.5 whitespace-pre-wrap wrap-anywhere">{children}</p>
    {buttons.map((b, i) => <p key={i} className="border-t border-line-strong/40 px-3.5 py-2.5 text-center text-accent-fg font-medium">{b}</p>)}
  </div>
);

const Ask = ({ text, button }: { text: string; button: string }) => (
  <>
    <Bubble buttons={[button || "Button"]}>{text || "…"}</Bubble>
    <p className="max-w-60 self-end rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-white wrap-anywhere">{button || "Button"}</p>
  </>
);
