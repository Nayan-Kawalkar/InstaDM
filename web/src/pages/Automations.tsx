import { useState } from "react";
import { Button, Card, Checkbox, CheckboxGroup, Chip, Dialog, EmptyState, Menu, MenuItem, MenuSeparator, MenuTrigger, Modal, SearchField, Select, SelectItem, Switch } from "@windesign-ds/react";
import { RiAddLine, RiDeleteBinLine, RiFileCopyLine, RiFlashlightLine, RiGroupLine, RiMore2Fill, RiSearchLine } from "@remixicon/react";
import { Count, Cover, Metric, PageHeader, Segmented } from "../components/common";
import { accountLabel, blankAutomation, num, plural, scopeSummary } from "../lib";
import { useStore } from "../store";
import type { Automation } from "../types";

type Status = "all" | "on" | "off";
type Sort = "newest" | "comments" | "delivered" | "name";

export function Automations() {
  const { data, go, edit } = useStore();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const [sort, setSort] = useState<Sort>("newest");
  const [copying, setCopying] = useState<Automation | null>(null);
  const all = data.automations;
  const on = all.filter((a) => a.enabled).length;
  const count = (a: Automation, f: "comments" | "delivered") => data.stats[a.id!]?.[f] ?? 0;
  const q = query.toLowerCase().trim();
  const list = all
    .filter((a) => !q || a.name.toLowerCase().includes(q) || a.trigger.keywords.some((k) => k.includes(q)))
    .filter((a) => status === "all" || a.enabled === (status === "on"))
    .sort((x, y) => (sort === "name" ? x.name.localeCompare(y.name) : sort === "newest" ? (y.createdAt ?? "").localeCompare(x.createdAt ?? "") : count(y, sort) - count(x, sort)));

  return (
    <>
      <PageHeader title="Auto-DMs" description="Each one watches some reels, waits for a keyword, and sends the links you choose." actions={<Button leadingIcon={RiAddLine} isDisabled={!data.accountId} onPress={() => edit(blankAutomation())}>New auto-DM</Button>} />
      {all.length === 0 ? (
        <EmptyState variant="ruled" icon={RiFlashlightLine} title="No auto-DMs yet" description="Pick a reel and choose what people get when they comment on it." actions={<Button onPress={() => go("reels")}>Choose a reel</Button>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Status" value={status} onChange={setStatus} options={[{ id: "all", label: <>All<Count>{all.length}</Count></> }, { id: "on", label: <>On<Count>{on}</Count></> }, { id: "off", label: <>Off<Count>{all.length - on}</Count></> }]} />
            <SearchField aria-label="Search auto-DMs" placeholder="Search by name or keyword" value={query} onChange={setQuery} className="w-full sm:w-72" />
            <Select aria-label="Sort by" value={sort} onChange={(k) => k && setSort(k as Sort)} className="w-full sm:ms-auto sm:w-44">
              <SelectItem id="newest">Newest first</SelectItem>
              <SelectItem id="comments">Most comments</SelectItem>
              <SelectItem id="delivered">Most delivered</SelectItem>
              <SelectItem id="name">Name</SelectItem>
            </Select>
          </div>
          {list.length ? (
            <Card as="section" aria-label="Auto-DMs"><ul>{list.map((a) => <Row key={a.id} a={a} comments={count(a, "comments")} delivered={count(a, "delivered")} onCopy={() => setCopying(a)} />)}</ul></Card>
          ) : (
            <EmptyState variant="ruled" icon={RiSearchLine} title="No matches" description="Try another word, or show all auto-DMs." actions={<Button variant="secondary" onPress={() => { setQuery(""); setStatus("all"); }}>Clear filters</Button>} />
          )}
        </>
      )}
      {copying && <CopyDialog a={copying} onClose={() => setCopying(null)} />}
    </>
  );
}

function Row({ a, comments, delivered, onCopy }: { a: Automation; comments: number; delivered: number; onCopy: () => void }) {
  const { data, media, edit, change, confirm } = useStore();
  const [pending, setPending] = useState<boolean | null>(null);
  const { keywords } = a.trigger;

  async function toggle(enabled: boolean) {
    setPending(enabled);
    await change({ action: "toggleAutomation", id: a.id, enabled });
    setPending(null);
  }
  async function act(key: unknown) {
    if (key === "duplicate") edit({ ...a, id: null, name: `${a.name} (copy)`, enabled: false }, true);
    if (key === "copy") onCopy();
    if (key === "delete" && (await confirm({ title: `Delete “${a.name}”?`, body: "People commenting on its reels won't get DMs anymore. This can't be undone.", action: "Delete", danger: true })))
      void change({ action: "deleteAutomation", id: a.id }, "Auto-DM deleted");
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line px-5 py-4 first:border-t-0 md:flex-nowrap">
      <Switch aria-label={`${a.name} is on`} isSelected={pending ?? a.enabled} isDisabled={pending !== null} onChange={toggle} />
      {a.scope === "media" && <Cover media={media.items.find((m) => m.id === a.mediaIds[0])} className="hidden h-14 w-10 rounded-control-sm sm:grid" />}
      <div className="min-w-0 flex-1 basis-3/5 md:basis-auto">
        <h2 className="truncate text-body-lg">
          <button type="button" onClick={() => edit(a)} className={`max-w-full cursor-pointer truncate rounded-xs text-body-md-strong hover:underline focus-visible:outline-2 focus-visible:outline-focus ${a.enabled ? "text-fg" : "text-fg-secondary"}`}>{a.name}</button>
        </h2>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Chip color="neutral" variant="caption">{scopeSummary(a)}</Chip>
          {!keywords.length && <Chip color="blue" variant="caption">Any comment</Chip>}
          {keywords.slice(0, 3).map((k) => <Chip key={k} color="blue" variant="caption">{k}</Chip>)}
          {keywords.length > 3 && <Chip color="neutral" variant="caption">+{keywords.length - 3}</Chip>}
          {a.requireFollow && <Chip color="yellow" variant="caption">Followers only</Chip>}
          <Chip color="neutral" variant="caption">{a.delivery.resources.length ? plural(a.delivery.resources.length, "link") : "Message only"}</Chip>
        </div>
      </div>
      <div className="flex gap-4"><Metric value={num(comments)} label="comments" /><Metric value={num(delivered)} label="delivered" /></div>
      <div className="ms-auto flex gap-1">
        <Button size="sm" variant="secondary" aria-label={`Edit ${a.name}`} onPress={() => edit(a)}>Edit</Button>
        <MenuTrigger>
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${a.name}`} />
          <Menu onAction={act}>
            <MenuItem id="duplicate" icon={RiFileCopyLine}>Duplicate</MenuItem>
            {data.accounts.length > 1 && <MenuItem id="copy" icon={RiGroupLine}>Copy to another account</MenuItem>}
            <MenuSeparator />
            <MenuItem id="delete" icon={RiDeleteBinLine} variant="danger">Delete</MenuItem>
          </Menu>
        </MenuTrigger>
      </div>
    </li>
  );
}

function CopyDialog({ a, onClose }: { a: Automation; onClose: () => void }) {
  const { data, change } = useStore();
  const [to, setTo] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function copy() {
    setBusy(true);
    if (await change({ action: "copyAutomation", id: a.id, to }, `Copied to ${plural(to.length, "account")}`)) onClose();
    else setBusy(false);
  }
  return (
    <Modal isOpen onOpenChange={(open) => !open && onClose()} size="sm">
      <Dialog title={`Copy “${a.name}”`} description="Copies start switched off. Open each one to choose that account's reels, then turn it on."
        footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button isDisabled={!to.length} isPending={busy} onPress={copy}>Copy</Button></>}>
        <CheckboxGroup label="Copy to" value={to} onChange={setTo}>
          {data.accounts.filter((x) => x.id !== data.accountId).map((x) => <Checkbox key={x.id} value={x.id}>{accountLabel(x)}</Checkbox>)}
        </CheckboxGroup>
      </Dialog>
    </Modal>
  );
}
