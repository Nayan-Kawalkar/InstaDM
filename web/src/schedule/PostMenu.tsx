import { RiCalendarScheduleLine, RiDeleteBinLine, RiDraftLine, RiEditLine, RiMore2Fill, RiRepeatLine, RiSendPlaneLine } from "@remixicon/react";
import { bundleName, isOpen, isWaiting, type Bundle, type Post } from "./types";
import { Button, Menu, MenuItem, MenuSeparator, MenuTrigger } from "../ui";

export interface PostActions { onOpen: (b: Bundle) => void; onNow: (b: Bundle) => void; onTime: (b: Bundle) => void; onDraft: (b: Bundle) => void; onAgain: (b: Bundle) => void; onRemove: (b: Bundle) => void }

const due = (p: Post) => p.status === "scheduled" && Date.parse(p.at!) <= Date.now();
/** The halves that can still be changed. */
export const editable = (b: Bundle) => b.filter((p) => isOpen(p) && !due(p));

/** It's public everywhere it was sent, so it can go out once more. */
export const canRepeat = (b: Bundle) => b.every((p) => p.status === "published" && !isWaiting(p));

export function PostMenu({ b, onOpen, onNow, onTime, onDraft, onAgain, onRemove, className }: PostActions & { b: Bundle; className?: string }) {
  if (b.every((p) => p.status === "publishing")) return null;
  const open = editable(b), failed = open.some((p) => p.status === "failed"), drafts = open.every((p) => p.status === "draft"), again = canRepeat(b);
  const act: Record<string, (b: Bundle) => void> = { edit: onOpen, time: onTime, now: onNow, draft: onDraft, again: onAgain, delete: onRemove };
  return (
    <MenuTrigger>
      <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${bundleName(b)}`} className={className} />
      <Menu onAction={(k) => act[k as string]?.(b)}>
        {open.length > 0 && <MenuItem id="edit" icon={RiEditLine}>Edit</MenuItem>}
        {open.length > 0 && <MenuItem id="time" icon={RiCalendarScheduleLine}>{drafts ? "Schedule" : "Reschedule"}</MenuItem>}
        {open.length > 0 && <MenuItem id="now" icon={RiSendPlaneLine}>{failed ? "Try again" : "Post now"}</MenuItem>}
        {open.length > 0 && !drafts && <MenuItem id="draft" icon={RiDraftLine}>Move to drafts</MenuItem>}
        {again && <MenuItem id="again" icon={RiRepeatLine}>Post again</MenuItem>}
        {again && <MenuItem id="draft" icon={RiDraftLine} description="The posted one stays up">Copy to drafts</MenuItem>}
        {(open.length > 0 || again) && <MenuSeparator />}
        <MenuItem id="delete" icon={RiDeleteBinLine} danger>{b.every((p) => p.status === "published") ? "Remove from list" : "Delete"}</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}
