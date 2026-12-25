import { useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiEditLine, RiFileCopyLine, RiFlashlightLine, RiGroupLine, RiMore2Fill, RiSearchLine } from "@remixicon/react";
import { Count, Cover, Metric, PageHeader, Path, Toolbar } from "../components/common";
import { accountLabel, blankAutomation, num, plural, scopeSummary } from "../lib";
import { useStore } from "../store";
import type { Automation } from "../types";
import { Button, Card, Checkbox, CheckboxGroup, EmptyState, Menu, MenuItem, MenuSeparator, MenuTrigger, Modal, SearchField, Segmented, Select, Switch, cx, nativeRing } from "../ui";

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
      <PageHeader title="Auto-DMs" description="When someone comments your word, they get your links in a DM." actions={<Button className="max-lg:hidden" leadingIcon={RiAddLine} isDisabled={!data.accountId} onPress={() => edit(blankAutomation())}>New auto-DM</Button>} />
      {all.length === 0 ? (
        <EmptyState icon={RiFlashlightLine} title="No auto-DMs yet" description="Pick a reel and choose what people get when they comment on it." actions={<Button onPress={() => go("instagram")}>Choose a reel</Button>} />
      ) : (
        <>
          <Toolbar>
            <Segmented label="Status" value={status} onChange={setStatus} options={[{ id: "all", label: <>All<Count>{all.length}</Count></> }, { id: "on", label: <>On<Count>{on}</Count></> }, { id: "off", label: <>Off<Count>{all.length - on}</Count></> }]} />
            <SearchField aria-label="Search auto-DMs" placeholder="Name or keyword" value={query} onChange={setQuery} className="min-w-40 flex-1 sm:max-w-64" />
            <Select aria-label="Sort by" value={sort} onChange={setSort} className="w-full sm:ms-auto sm:w-44" options={[{ id: "newest", label: "Newest first" }, { id: "comments", label: "Most comments" }, { id: "delivered", label: "Most received" }, { id: "name", label: "Name" }]} />
          </Toolbar>
          {list.length ? (
            <Card as="section" aria-label="Auto-DMs"><ul className="divide-y">{list.map((a) => <Row key={a.id} a={a} comments={count(a, "comments")} delivered={count(a, "delivered")} onCopy={() => setCopying(a)} />)}</ul></Card>
          ) : (
            <EmptyState icon={RiSearchLine} title="No matches" description="Try another word, or show all auto-DMs." actions={<Button variant="secondary" onPress={() => { setQuery(""); setStatus("all"); }}>Clear filters</Button>} />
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

  async function toggle(enabled: boolean) {
    setPending(enabled);
    await change({ action: "toggleAutomation", id: a.id, enabled });
    setPending(null);
  }
  async function act(key: unknown) {
    if (key === "edit") edit(a);
    if (key === "duplicate") edit({ ...a, id: null, name: `${a.name} (copy)`, enabled: false }, true);
    if (key === "copy") onCopy();
    if (key === "delete" && (await confirm({ title: `Delete “${a.name}”?`, body: "People commenting on its reels won't get DMs anymore. This can't be undone.", action: "Delete", danger: true })))
      void change({ action: "deleteAutomation", id: a.id }, "Auto-DM deleted");
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5 sm:flex-nowrap">
      <Cover media={media.items.find((m) => m.id === a.mediaIds[0])} className={cx("h-16 w-12 rounded-md transition-opacity", !a.enabled && "opacity-50")} />
      <div className="min-w-0 flex-1 basis-1/2 sm:basis-auto">
        <h2 className="flex"><button type="button" onClick={() => edit(a)} className={cx("max-w-full cursor-pointer truncate rounded-sm text-lg font-medium hover:text-accent-fg", nativeRing, !a.enabled && "text-fg-2")}>{a.name}</button></h2>
        <Path a={a} />
        <p className="text-sm text-fg-3">{scopeSummary(a)}</p>
      </div>
      <p className="me-auto text-sm text-fg-2 sm:hidden"><strong className="font-medium text-fg">{num(comments)}</strong> comments, <strong className="font-medium text-fg">{num(delivered)}</strong> received</p>
      <div className="hidden sm:flex"><Metric value={num(comments)} label="comments" /><Metric value={num(delivered)} label="received" /></div>
      <div className="flex items-center gap-2">
        <Switch aria-label={`${a.name} is on`} isSelected={pending ?? a.enabled} isDisabled={pending !== null} onChange={toggle} />
        <MenuTrigger>
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${a.name}`} />
          <Menu onAction={act}>
            <MenuItem id="edit" icon={RiEditLine}>Edit</MenuItem>
            <MenuItem id="duplicate" icon={RiFileCopyLine}>Duplicate</MenuItem>
            {data.accounts.length > 1 && <MenuItem id="copy" icon={RiGroupLine}>Copy to another account</MenuItem>}
            <MenuSeparator />
            <MenuItem id="delete" icon={RiDeleteBinLine} danger>Delete</MenuItem>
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
    <Modal title={`Copy “${a.name}”`} description="Copies start switched off. Open each one to choose that account's reels, then turn it on." onClose={onClose}
      footer={<><Button variant="secondary" onPress={onClose}>Cancel</Button><Button isDisabled={!to.length} isPending={busy} onPress={copy}>Copy</Button></>}>
        <CheckboxGroup label="Copy to" value={to} onChange={setTo}>
          {data.accounts.filter((x) => x.id !== data.accountId).map((x) => <Checkbox key={x.id} value={x.id}>{accountLabel(x)}</Checkbox>)}
        </CheckboxGroup>
    </Modal>
  );
}
