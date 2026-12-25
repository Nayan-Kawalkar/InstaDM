import { RiCalendarCheckLine, RiCalendarScheduleLine, RiChat1Line, RiDeleteBinLine, RiErrorWarningLine, RiFlashlightLine, RiLink, RiReplyLine, RiSendPlaneLine, RiSettings3Line, RiUserAddLine, type RemixiconComponentType } from "@remixicon/react";
import { timeAgo } from "../lib";
import type { ActivityEvent } from "../types";
import { cx } from "../ui";

const KINDS: Record<string, [RemixiconComponentType, string, string]> = {
  opener: [RiSendPlaneLine, "Sent the opening DM to", "Couldn't send the opening DM to"],
  follow_prompt: [RiUserAddLine, "Asked to follow:", "Couldn't ask to follow:"],
  delivered: [RiLink, "Delivered links to", "Couldn't deliver links to"],
  public_reply: [RiReplyLine, "Replied publicly to", "Couldn't reply publicly to"],
  youtube: [RiCalendarCheckLine, "Uploaded to YouTube", "Couldn't upload to YouTube"],
  published: [RiCalendarCheckLine, "Posted to Instagram", "Couldn't post to Instagram"],
  claude_edit: [RiFlashlightLine, "Claude saved the auto-DM", "Claude couldn't save"],
  claude_delete: [RiDeleteBinLine, "Claude deleted the auto-DM", "Claude couldn't delete"],
  claude_post: [RiCalendarScheduleLine, "Claude scheduled the post", "Claude couldn't schedule"],
  claude_post_delete: [RiDeleteBinLine, "Claude deleted the planned post", "Claude couldn't delete the post"],
  claude_file_delete: [RiDeleteBinLine, "Claude deleted the resource file", "Claude couldn't delete the file"],
  claude_settings: [RiSettings3Line, "Claude changed the settings", "Claude couldn't change the settings"],
  claude_reply: [RiReplyLine, "Claude replied to a comment", "Claude couldn't reply to a comment"],
  claude_dm: [RiSendPlaneLine, "Claude sent a DM", "Claude couldn't send a DM"],
};

export function ActivityFeed({ events, compact = false }: { events: ActivityEvent[]; compact?: boolean }) {
  return (
    <ul className="divide-y">
      {events.map((e, i) => {
        const [KindIcon, done, notDone] = KINDS[e.type] ?? [RiChat1Line, e.type, `Failed: ${e.type}`];
        const failed = e.ok === false;
        const Icon = failed ? RiErrorWarningLine : KindIcon;
        const detail = [e.automation, !compact && e.text && `commented “${e.text}”`].filter(Boolean).join(", ");
        return (
          <li key={`${e.t}-${i}`} className="flex gap-3 px-5 py-3">
            <Icon aria-hidden className={cx("mt-0.5 size-4.5 shrink-0", failed ? "text-bad" : e.type === "delivered" ? "text-good" : "text-fg-3")} />
            <div className="min-w-0 flex-1">
              <p className="wrap-anywhere">
                {failed ? notDone : done} {!e.type.startsWith("claude_") && !["published", "youtube"].includes(e.type) && <strong className="font-medium">{e.user ? "@" + e.user : "someone"}</strong>}
              </p>
              {detail && <p className="text-sm text-fg-2 wrap-anywhere">{detail}</p>}
              {failed && <p className="mt-1 text-sm text-bad wrap-anywhere">{e.error ?? "Unknown error"}</p>}
            </div>
            <time dateTime={e.t} title={new Date(e.t).toLocaleString(undefined, { hour12: true })} className="shrink-0 text-xs text-fg-2">{timeAgo(e.t)}</time>
          </li>
        );
      })}
    </ul>
  );
}
