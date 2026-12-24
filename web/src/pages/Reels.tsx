import { useState } from "react";
import { Alert, Button, Card, Chip, EmptyState, Link, SearchField, Skeleton, SkeletonGroup } from "@windesign-ds/react";
import { RiAddLine, RiFilmLine, RiRefreshLine, RiSearchLine } from "@remixicon/react";
import { Cover, PageHeader, Segmented } from "../components/common";
import { autosForMedia, blankAutomation, captionShort, mediaType, plural, timeAgo } from "../lib";
import { useStore } from "../store";
import type { Media } from "../types";

type Filter = "all" | "with" | "without";
const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5";

export function Reels() {
  const { data, media, loadMedia, go } = useStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const loading = media.status === "loading";
  const q = query.toLowerCase().trim();
  const list = media.items.filter((m) => {
    if (q && !(m.caption ?? "").toLowerCase().includes(q)) return false;
    return filter === "all" || autosForMedia(data.automations, m.id).some((a) => a.enabled) === (filter === "with");
  });

  return (
    <>
      <PageHeader title="Reels and posts" description="Choose a reel to set what people get when they comment on it. Reels without an auto-DM are left alone." actions={<Button variant="secondary" leadingIcon={RiRefreshLine} isDisabled={loading} onPress={() => loadMedia()}>Refresh</Button>} />
      {media.status === "error" && <Alert tone="danger" title="Couldn't load your posts" actions={<Button size="sm" onPress={() => go("accounts")}>Check in Accounts</Button>}>{media.error}</Alert>}
      {!media.items.length && loading && <SkeletonGroup label="Loading your reels" className={GRID}>{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-80" />)}</SkeletonGroup>}
      {!media.items.length && media.status === "ready" && <EmptyState variant="ruled" icon={RiFilmLine} title="No posts yet" description="Post a reel on Instagram, then choose Refresh." />}
      {media.items.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Show" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "with", label: "With auto-DM" }, { id: "without", label: "Without" }]} />
            <SearchField aria-label="Search captions" placeholder="Search captions" value={query} onChange={setQuery} className="w-full sm:w-72" />
          </div>
          {list.length ? <ul className={GRID}>{list.map((m) => <ReelCard key={m.id} m={m} />)}</ul> : <EmptyState variant="ruled" icon={RiSearchLine} title="No reels match" description="Try another word or filter." />}
          {media.after && <Button variant="secondary" className="self-center" isPending={loading} onPress={() => loadMedia(true)}>Load older posts</Button>}
        </>
      )}
    </>
  );
}

function ReelCard({ m }: { m: Media }) {
  const { data, edit } = useStore();
  const autos = autosForMedia(data.automations, m.id);
  const own = autos.find((a) => a.scope === "media");
  const active = autos.find((a) => a.enabled);
  const label = active?.name ?? (autos[0] ? `${autos[0].name} · off` : "No auto-DM");
  return (
    <Card as="li" className="flex flex-col overflow-hidden">
      <div className="relative">
        <Cover media={m} className="aspect-4/5 w-full" />
        <span className="absolute start-2 top-2"><Chip color="neutral" variant="caption">{mediaType(m.type)}</Chip></span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <p className="line-clamp-2 text-body-sm-strong text-fg">{captionShort(m, 90)}</p>
        <p className="text-caption text-fg-secondary">{timeAgo(m.timestamp)} · {plural(m.comments, "comment")}</p>
        <Chip color={active ? "lime" : autos.length ? "yellow" : "neutral"} variant="caption" className="max-w-full self-start"><span className="truncate">{label}</span></Chip>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
          {own ? <Button size="sm" variant="secondary" onPress={() => edit(own)}>Edit auto-DM</Button> : <Button size="sm" leadingIcon={RiAddLine} onPress={() => edit(blankAutomation(m))}>Add auto-DM</Button>}
          <Link href={m.permalink} target="_blank" rel="noopener" className="text-body-sm">Open</Link>
        </div>
      </div>
    </Card>
  );
}
