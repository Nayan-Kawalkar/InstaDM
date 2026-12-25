import { useState } from "react";
import { RiAddLine, RiChat3Fill, RiExternalLinkLine, RiFilmLine, RiRefreshLine, RiSearchLine } from "@remixicon/react";
import { Cover, PageHeader, Toolbar } from "../components/common";
import { autosForMedia, blankAutomation, captionShort, mediaType, num, timeAgo } from "../lib";
import { useStore } from "../store";
import type { Media } from "../types";
import { Alert, Button, EmptyState, Loading, SearchField, Segmented, Skeleton, cx, nativeRing } from "../ui";

type Filter = "all" | "with" | "without";
const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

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
      <PageHeader title="Reels and posts" description="Choose a reel to set what people get when they comment on it." actions={<Button variant="secondary" leadingIcon={RiRefreshLine} isDisabled={loading} onPress={() => loadMedia()}>Refresh</Button>} />
      {media.status === "error" && <Alert tone="danger" title="Couldn't load your posts" actions={<Button size="sm" onPress={() => go("accounts")}>Check in Accounts</Button>}>{media.error}</Alert>}
      {!media.items.length && loading && <Loading label="Loading your reels" className={GRID}>{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-80" />)}</Loading>}
      {!media.items.length && media.status === "ready" && <EmptyState icon={RiFilmLine} title="No posts yet" description="Post a reel on Instagram, then choose Refresh." />}
      {media.items.length > 0 && (
        <>
          <Toolbar>
            <Segmented label="Show" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "with", label: "With auto-DM" }, { id: "without", label: "Without" }]} />
            <SearchField aria-label="Search captions" placeholder="Search captions" value={query} onChange={setQuery} className="min-w-40 flex-1 sm:max-w-64" />
          </Toolbar>
          {list.length ? <ul className={GRID}>{list.map((m) => <ReelCard key={m.id} m={m} />)}</ul> : <EmptyState icon={RiSearchLine} title="No reels match" description="Try another word or filter." />}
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
  const all = autos.find((a) => a.scope === "all" && a.enabled);
  return (
    <li className="group flex min-w-0 flex-col">
      <div className="relative overflow-hidden rounded-lg">
        <Cover media={m} className="aspect-4/5 w-full" />
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-linear-to-t from-black/75 to-transparent px-3 pt-10 pb-2.5 text-sm font-medium text-white">
          <span className="flex items-center gap-1.5"><RiChat3Fill aria-hidden className="size-3.5" />{num(m.comments)}<span className="sr-only"> comments</span></span>
          <a href={m.permalink} target="_blank" rel="noopener" aria-label={`Open on Instagram: ${captionShort(m)}`} className={cx("-m-1.5 rounded-sm p-1.5 focus-visible:outline-white", nativeRing)}><RiExternalLinkLine aria-hidden className="size-4" /></a>
        </div>
      </div>
      <p className="mt-2.5 line-clamp-2 font-medium wrap-anywhere">{captionShort(m, 90)}</p>
      <p className="text-sm text-fg-2">{mediaType(m.type)}, {timeAgo(m.timestamp)}</p>
      <div className="mt-auto pt-2.5">
        {own ? <Button size="sm" variant="secondary" className="w-full" aria-label={`Edit ${own.name}`} onPress={() => edit(own)}><span className="flex max-w-full items-center gap-2 overflow-hidden"><span aria-hidden className={cx("size-2 shrink-0 rounded-full", own.enabled ? "bg-good" : "bg-warn")} /><span className="max-w-28 truncate">{own.enabled ? own.name : `${own.name} (off)`}</span></span></Button>
          : <Button size="sm" className="w-full" leadingIcon={RiAddLine} aria-label={`Add an auto-DM to ${captionShort(m)}`} onPress={() => edit(blankAutomation(m))}>Auto-DM</Button>}
        {!own && all && <p className="mt-1.5 truncate text-xs text-fg-2">{all.name} runs on all posts</p>}
      </div>
    </li>
  );
}
