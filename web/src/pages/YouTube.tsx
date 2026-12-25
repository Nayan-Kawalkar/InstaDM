import { useCallback, useEffect, useState } from "react";
import { RiAddLine, RiRefreshLine, RiVideoLine, RiYoutubeLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { PageHeader } from "../components/common";
import { PostList, Totals } from "../components/PostList";
import { brandLabel, duration } from "../lib";
import { ComingUp, useSchedule } from "../schedule/ComingUp";
import { ConnectYouTube } from "../schedule/YouTube";
import { useStore } from "../store";
import type { ChannelVideos, Video } from "../types";
import { Alert, Badge, Button, EmptyState, Loading, Skeleton, type Tone } from "../ui";

const STATE: Partial<Record<Video["state"], [string, Tone]>> = { private: ["Private", "warn"], unlisted: ["Unlisted", "neutral"], scheduled: ["Scheduled", "accent"], refused: ["Refused by YouTube", "bad"] };

export function YouTube() {
  const { data, compose, go } = useStore();
  const account = data.accountId;
  const brand = data.accounts.find((a) => a.id === account);
  const info = useSchedule();
  const [videos, setVideos] = useState<ChannelVideos | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);

  const load = useCallback(async (after?: string | null) => {
    if (!account) return;
    setLoading(true);
    try {
      const next = await api<ChannelVideos>(`/api/media?platform=youtube&account=${encodeURIComponent(account)}${after ? `&after=${encodeURIComponent(after)}` : ""}`);
      setVideos((v) => (after && v ? { ...next, items: [...v.items, ...next.items] } : next));
      setError("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [account]);
  useEffect(() => { void load(); }, [load]);

  const channel = videos?.channel;
  const items = videos?.items ?? [];
  // Posted from here to go public, yet still private: YouTube does this to apps it hasn't audited.
  const sent = new Set(info?.posts.filter((p) => p.platform === "youtube" && Date.parse(p.publishedAt ?? "") < Date.now() - 10 * 60_000).map((p) => p.permalink));
  const held = items.filter((v) => v.state === "private" && sent.has(v.permalink));

  return (
    <>
      <PageHeader title="YouTube" description={channel ? `How your videos on ${channel.title} are doing.` : "How your videos are doing."}
        actions={channel && <><Button variant="secondary" leadingIcon={RiRefreshLine} isDisabled={loading} onPress={() => load()}>Refresh</Button><Button className="max-lg:hidden" leadingIcon={RiAddLine} onPress={() => compose(true)}>Schedule a post</Button></>} />
      {error && <Alert tone="danger" title="Couldn't load your videos" actions={<><Button size="sm" onPress={() => load()}>Try again</Button><Button size="sm" variant="secondary" onPress={() => go("accounts")}>Check in Brands</Button></>}>{error}</Alert>}
      {held.length > 0 && <Alert tone="warning" title={held.length === 1 ? "YouTube kept a video private" : `YouTube kept ${held.length} videos private`}>YouTube does this to videos sent by apps it hasn't audited. You can upload the video yourself in YouTube Studio, or ask YouTube to audit your app.</Alert>}
      {!videos && loading && <Loading label="Loading your videos" className="flex flex-col gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20" />)}</Loading>}
      {videos && !channel && <EmptyState icon={RiYoutubeLine} title="Connect your channel" description="See how your videos are doing, and post to Instagram and YouTube at the same time." actions={<Button isDisabled={!info} onPress={() => setConnecting(true)}>Connect YouTube</Button>} />}
      {channel && (
        <>
          <Totals label="Your channel" items={[{ label: "Subscribers", value: channel.subscribers }, { label: "Views in total", value: channel.views }, { label: "Videos", value: channel.videos }]} />
          <ComingUp info={info} platform="youtube" />
          {items.length ? (
            <PostList noun="videos" measures={["views", "likes", "comments"]} items={items.map((v) => {
              const state = STATE[v.state];
              return {
                id: v.id, title: v.title, permalink: v.permalink, timestamp: v.timestamp, kind: duration(v.seconds), numbers: v, public: v.state === "public",
                badge: state && <Badge tone={state[1]}>{state[0]}</Badge>,
                cover: <span className="relative grid h-14 w-24 shrink-0 place-items-center overflow-hidden rounded-md bg-muted text-fg-3"><RiVideoLine aria-hidden className="size-5" />{v.thumb && <img src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />}</span>,
              };
            })} />
          ) : <EmptyState icon={RiVideoLine} title="No videos yet" description="Videos on your channel show up here." actions={<Button onPress={() => compose(true)}>Schedule a post</Button>} />}
          {videos.after && <Button variant="secondary" className="self-center" isPending={loading} onPress={() => load(videos.after)}>Load older videos</Button>}
        </>
      )}
      {connecting && info && <ConnectYouTube accountId={info.accountId} name={brand ? brandLabel(brand) : "this brand"} ready={info.youtube.ready} onClose={() => setConnecting(false)} />}
    </>
  );
}
