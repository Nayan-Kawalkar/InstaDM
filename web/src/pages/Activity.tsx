import { useState } from "react";
import { Button, Card, EmptyState, SearchField, Select, SelectItem, toast } from "@windesign-ds/react";
import { RiPulseLine, RiRefreshLine, RiSearchLine } from "@remixicon/react";
import { errorText } from "../api";
import { ActivityFeed } from "../components/ActivityFeed";
import { PageHeader } from "../components/common";
import { useStore } from "../store";
import type { ActivityEvent } from "../types";

const FILTERS: Record<string, [string, (e: ActivityEvent) => boolean]> = {
  all: ["Everything", () => true],
  delivered: ["Delivered", (e) => e.type === "delivered" && e.ok !== false],
  follow: ["Asked to follow", (e) => e.type === "follow_prompt" && e.ok !== false],
  published: ["Posted", (e) => ["published", "youtube"].includes(e.type) && e.ok !== false],
  failed: ["Failed", (e) => e.ok === false],
  claude: ["By Claude", (e) => e.type.startsWith("claude_")],
};

function dayName(key: string) {
  if (key === new Date().toDateString()) return "Today";
  if (key === new Date(Date.now() - 86400_000).toDateString()) return "Yesterday";
  return new Date(key).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

export function Activity() {
  const { data, reload, change, confirm } = useStore();
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const all = data.activity;
  const q = query.toLowerCase().trim().replace(/^@/, "");
  const rows = all.filter(FILTERS[filter][1]).filter((e) => !q || [e.user, e.automation, e.text].some((x) => x?.toLowerCase().includes(q)));
  const days = new Map<string, ActivityEvent[]>();
  for (const e of rows) {
    const key = new Date(e.t).toDateString();
    days.set(key, [...(days.get(key) ?? []), e]);
  }

  async function refresh() {
    setBusy(true);
    try {
      await reload();
      toast.success("Up to date", { timeout: 2000 });
    } catch (e) {
      toast.error("Couldn't refresh", { description: errorText(e) });
    }
    setBusy(false);
  }
  async function clear() {
    if (await confirm({ title: "Clear activity?", body: "This removes the activity history. Your auto-DMs and totals aren't affected.", action: "Clear", danger: true })) void change({ action: "clearActivity" }, "Activity cleared");
  }

  return (
    <>
      <PageHeader title="Activity" description="What the bot did, most recent first. If something failed, Instagram's reason is shown." actions={
        <>
          {all.length > 0 && <Button variant="tertiary" onPress={clear}>Clear</Button>}
          <Button variant="secondary" leadingIcon={RiRefreshLine} isPending={busy} onPress={refresh}>Refresh</Button>
        </>
      } />
      {all.length === 0 ? (
        <EmptyState variant="ruled" icon={RiPulseLine} title="No activity yet" description="Comment your keyword on a reel from a second account to try it out." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Select aria-label="Show" value={filter} onChange={(k) => k && setFilter(String(k))} className="w-full sm:w-56">
              {Object.entries(FILTERS).map(([id, [label, match]]) => <SelectItem key={id} id={id}>{`${label} (${all.filter(match).length})`}</SelectItem>)}
            </Select>
            <SearchField aria-label="Search activity" placeholder="Search a person or auto-DM" value={query} onChange={setQuery} className="w-full sm:w-72" />
          </div>
          {rows.length === 0 && <EmptyState variant="ruled" icon={RiSearchLine} title="No matches" description="Nothing recent fits this filter." />}
          {[...days].map(([key, events]) => (
            <section key={key} className="flex flex-col gap-2">
              <h2 className="text-body-md-strong text-fg-secondary">{dayName(key)}</h2>
              <Card><ActivityFeed events={events} /></Card>
            </section>
          ))}
        </>
      )}
    </>
  );
}
