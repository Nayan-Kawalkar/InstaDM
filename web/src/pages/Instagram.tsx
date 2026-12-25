import { useState } from "react";
import { RiAddLine, RiFilmLine, RiInstagramLine, RiRefreshLine } from "@remixicon/react";
import { Cover, PageHeader } from "../components/common";
import { PostList, Totals } from "../components/PostList";
import { autosForMedia, blankAutomation, captionShort, mediaType, plural } from "../lib";
import { ComingUp, useSchedule } from "../schedule/ComingUp";
import { useStore } from "../store";
import type { Media } from "../types";
import { Alert, Button, EmptyState, Loading, Segmented, Skeleton, cx } from "../ui";

type Filter = "all" | "with" | "without";

export function Instagram() {
  const { data, media, loadMedia, go, compose } = useStore();
  const info = useSchedule();
  const brand = data.accounts.find((a) => a.id === data.accountId);
  const [filter, setFilter] = useState<Filter>("all");
  const loading = media.status === "loading";
  const { items, insights } = media;
  const sum = (f: (m: Media) => number | null) => items.reduce((n, m) => n + (f(m) ?? 0), 0);
  const shown = items.filter((m) => filter === "all" || autosForMedia(data.automations, m.id).some((a) => a.enabled) === (filter === "with"));
  const name = data.account.ok ? "@" + data.account.username : "";

  return (
    <>
      <PageHeader title="Instagram" description={name ? `How your reels and posts on ${name} are doing.` : "How your reels and posts are doing."}
        actions={<><Button variant="secondary" leadingIcon={RiRefreshLine} isDisabled={loading} onPress={() => loadMedia()}>Refresh</Button><Button className="max-lg:hidden" leadingIcon={RiAddLine} isDisabled={!data.accountId} onPress={() => compose(true)}>Schedule a post</Button></>} />
      {brand?.instagram === false && <EmptyState icon={RiInstagramLine} title="No Instagram account yet" description="Connect the one that belongs to this brand to see its posts here." actions={<Button onPress={() => go("accounts")}>Connect Instagram</Button>} />}
      {brand?.instagram !== false && media.status === "error" && <Alert tone="danger" title="Couldn't load your posts" actions={<Button size="sm" onPress={() => go("accounts")}>Check in Brands</Button>}>{media.error}</Alert>}
      {items.length > 0 && (
        <Totals label={`Your last ${plural(items.length, "post")}`} items={[
          { label: "Followers", value: data.account.followers_count },
          ...(insights ? [{ label: `Views, last ${plural(items.length, "post")}`, value: sum((m) => m.views) }] : []),
          { label: `Likes, last ${plural(items.length, "post")}`, value: sum((m) => m.likes) },
          { label: `Comments, last ${plural(items.length, "post")}`, value: sum((m) => m.comments) },
        ]} />
      )}
      <ComingUp info={info} platform="instagram" />
      {items.length > 0 && !insights && <Alert tone="warning" title="Views, shares and saves aren't available">Your token doesn't include insights. In your Meta app, add the instagram_business_manage_insights permission, make a new token, and update it in Brands.</Alert>}
      {!items.length && loading && <Loading label="Loading your posts" className="flex flex-col gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}</Loading>}
      {!items.length && media.status === "ready" && <EmptyState icon={RiFilmLine} title="No posts yet" description="Your reels and posts show up here once they're on Instagram." />}
      {items.length > 0 && (
        <>
          <PostList noun="posts" measures={insights ? ["views", "likes", "comments", "shares", "saves"] : ["likes", "comments"]}
            filter={<Segmented label="Show" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "with", label: "With auto-DM" }, { id: "without", label: "Without" }]} />}
            items={shown.map((m) => ({
              id: m.id, title: captionShort(m, 90), permalink: m.permalink, timestamp: m.timestamp, kind: mediaType(m.type), numbers: m,
              cover: <Cover media={m} className="h-16 w-12 rounded-md" />, action: <AutoDm m={m} />,
            }))} />
          {media.after && <Button variant="secondary" className="self-center" isPending={loading} onPress={() => loadMedia(true)}>Load older posts</Button>}
        </>
      )}
    </>
  );
}

function AutoDm({ m }: { m: Media }) {
  const { data, edit } = useStore();
  const own = autosForMedia(data.automations, m.id).find((a) => a.scope === "media");
  if (!own) return <Button size="sm" variant="secondary" leadingIcon={RiAddLine} aria-label={`Add an auto-DM to ${captionShort(m)}`} onPress={() => edit(blankAutomation(m))}>Auto-DM</Button>;
  return (
    <Button size="sm" variant="secondary" aria-label={`Edit ${own.name}`} onPress={() => edit(own)}>
      <span className="flex items-center gap-2"><span aria-hidden className={cx("size-2 shrink-0 rounded-full", own.enabled ? "bg-good" : "bg-warn")} /><span className="max-w-28 truncate">{own.enabled ? own.name : `${own.name} (off)`}</span></span>
    </Button>
  );
}
