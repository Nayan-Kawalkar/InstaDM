import { RiDeleteBinLine, RiEditLine, RiMore2Fill, RiSendPlaneLine } from "@remixicon/react";
import { bundleName, isOpen, type Bundle, type Post } from "./types";
import { Button, Menu, MenuItem, MenuSeparator, MenuTrigger } from "../ui";

export interface PostActions { onOpen: (b: Bundle) => void; onNow: (b: Bundle) => void; onRemove: (b: Bundle) => void }

const due = (p: Post) => p.status === "scheduled" && Date.parse(p.at!) <= Date.now();
/** The halves that can still be changed. */
export const editable = (b: Bundle) => b.filter((p) => isOpen(p) && !due(p));

export function PostMenu({ b, onOpen, onNow, onRemove, className }: PostActions & { b: Bundle; className?: string }) {
  if (b.every((p) => p.status === "publishing")) return null;
  const open = editable(b), failed = open.some((p) => p.status === "failed");
  return (
    <MenuTrigger>
      <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${bundleName(b)}`} className={className} />
      <Menu onAction={(k) => (k === "edit" ? onOpen(b) : k === "now" ? onNow(b) : onRemove(b))}>
        {open.length > 0 && <MenuItem id="edit" icon={RiEditLine}>Edit</MenuItem>}
        {open.length > 0 && <MenuItem id="now" icon={RiSendPlaneLine}>{failed ? "Try again" : "Post now"}</MenuItem>}
        {open.length > 0 && <MenuSeparator />}
        <MenuItem id="delete" icon={RiDeleteBinLine} danger>{b.every((p) => p.status === "published") ? "Remove from list" : "Delete"}</MenuItem>
      </Menu>
    </MenuTrigger>
  );
}
