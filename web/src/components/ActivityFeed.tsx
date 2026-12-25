import { RiCalendarCheckLine, RiChat1Line, RiDeleteBinLine, RiErrorWarningLine, RiFlashlightLine, RiLink, RiReplyLine, RiSendPlaneLine, RiUserAddLine, type RemixiconComponentType } from "@remixicon/react";
import { timeAgo } from "../lib";
import type { ActivityEvent } from "../types";

const KINDS: Record<string, [RemixiconComponentType, string, string]> = {
  opener: [RiSendPlaneLine, "Sent the opening DM to", "Couldn't send the opening DM to"],
  follow_prompt: [RiUserAddLine, "Asked to follow:", "Couldn't ask to follow:"],
  delivered: [RiLink, "Delivered links to", "Couldn't deliver links to"],
  public_reply: [RiReplyLine, "Replied publicly to", "Couldn't reply publicly to"],
  youtube: [RiCalendarCheckLine, "Uploaded to YouTube", "Couldn't upload to YouTube"],
  published: [RiCalendarCheckLine, "Posted to Instagram", "Couldn't post to Instagram"],
  claude_edit: [RiFlashlightLine, "Claude saved the auto-DM", "Claude couldn't save"],
  claude_delete: [RiDeleteBinLine, "Claude deleted the auto-DM", "Claude couldn't delete"],
  claude_reply: [RiReplyLine, "Claude replied to a comment", "Claude couldn't reply to a comment"],
  claude_dm: [RiSendPlaneLine, "Claude sent a DM", "Claude couldn't send a DM"],
};

export function ActivityFeed({ events, compact = false }: { events: ActivityEvent[]; compact?: boolean }) {
  return (
    <ul>
      {events.map((e, i) => {
        const [KindIcon, done, notDone] = KINDS[e.type] ?? [RiChat1Line, e.type, `Failed: ${e.type}`];
        const failed = e.ok === false;
        const Icon = failed ? RiErrorWarningLine : KindIcon;
        const detail = [e.automation, !compact && e.text && `commented “${e.text}”`].filter(Boolean).join(" · ");
        return (
          <li key={`${e.t}-${i}`} className="flex gap-3 border-t border-line px-5 py-3 first:border-t-0">
            <span className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${failed ? "bg-status-danger text-status-danger-fg" : e.type === "delivered" ? "bg-status-success text-status-success-fg" : "bg-muted text-icon-secondary"}`}>
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-body-md text-fg wrap-anywhere">
                {failed ? notDone : done} {!e.type.startsWith("claude_") && !["published", "youtube"].includes(e.type) && <strong className="text-body-md-strong">{e.user ? "@" + e.user : "someone"}</strong>}
              </p>
              {detail && <p className="text-body-sm text-fg-secondary wrap-anywhere">{detail}</p>}
              {failed && <p className="mt-1 text-body-sm text-status-danger-text wrap-anywhere">{e.error ?? "Unknown error"}</p>}
            </div>
            <time dateTime={e.t} title={new Date(e.t).toLocaleString()} className="shrink-0 text-caption text-fg-secondary">{timeAgo(e.t)}</time>
          </li>
        );
      })}
    </ul>
  );
}
