import { useCallback, useEffect, useRef, useState } from "react";
import { RiAddLine, RiCalendarScheduleLine, RiDeleteBinLine, RiEditLine, RiFlashlightLine, RiMore2Fill, RiSendPlaneLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { Count, Cover, PageHeader } from "../components/common";
import { useStore } from "../store";
import { Month } from "../schedule/Month";
import { PostForm } from "../schedule/PostForm";
import { ConnectYouTube } from "../schedule/YouTube";
import { Thumb } from "../schedule/Thumb";
import { isWaiting, isYouTube, sortTime, timeOf, typeName, type Post, type PostDraft, type ScheduleData } from "../schedule/types";
import { Alert, Badge, Button, Card, EmptyState, Link, Menu, MenuItem, MenuSeparator, MenuTrigger, Segmented, Skeleton, toast } from "../ui";

type Tab = "upcoming" | "draft" | "published" | "failed";
const TAB_OF: Record<Post["status"], Tab> = { scheduled: "upcoming", publishing: "upcoming", draft: "draft", published: "published", failed: "failed" };
const tabOf = (p: Post) => (isWaiting(p) ? "upcoming" : TAB_OF[p.status]);
const EMPTY: Record<Tab, [string, string]> = {
  upcoming: ["Nothing scheduled", "Schedule a reel, photo, carousel, story or YouTube video, and it's posted for you."],
  draft: ["No drafts", "Save a post as a draft to finish it later."],
  published: ["Nothing posted from here yet", "Posts show up here once they're public."],
  failed: ["No failed posts", "If Instagram or YouTube refuses a post, it's kept here with the reason."],
};
const HOUR = 3600_000;

function dayName(ms: number) {
  const key = new Date(ms).toDateString();
  for (const [name, shift] of [["Today", 0], ["Tomorrow", 24], ["Yesterday", -24]] as const) if (key === new Date(Date.now() + shift * HOUR).toDateString()) return name;
  return new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}

export default function Schedule() {
  const { data, reload, confirm, loadMedia, composing, compose } = useStore();
  const account = data.accountId;
  const [info, setInfo] = useState<ScheduleData | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("upcoming");
  const [view, setView] = useState<"list" | "month">("list");
  const [form, setForm] = useState<{ start: PostDraft; wasScheduled: boolean } | null>(null);
  const [connecting, setConnecting] = useState(false);
  const published = useRef<number | null>(null);

  const show = useCallback((next: ScheduleData) => {
    const n = next.posts.filter((p) => p.status === "published").length;
    // Something just went out: its reel and auto-DM are new too.
    if (published.current !== null && n > published.current) {
      void reload().catch(() => {});
      loadMedia();
    }
    published.current = n;
    setInfo(next);
    setError("");
  }, [reload, loadMedia]);

  const load = useCallback(async () => {
    if (!account) return;
    try {
      show(await api<ScheduleData>(`/api/schedule?account=${encodeURIComponent(account)}`));
    } catch (e) {
      setError(errorText(e));
    }
  }, [account, show]);
  useEffect(() => { void load(); }, [load]);

  // Follow along while a post is about to go out.
  const soon = info?.posts.some((p) => TAB_OF[p.status] === "upcoming" && (p.status === "publishing" || Date.parse(p.at!) < Date.now() + 60_000)) ?? false;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void load(); }, soon ? 6000 : 60_000);
    return () => clearInterval(timer);
  }, [soon, load]);

  async function send(body: { action: string } & Record<string, unknown>, done?: string) {
    try {
      show(await api<ScheduleData>("/api/schedule", { body: { account, ...body } }));
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
      return false;
    }
  }
  const remove = async (id: string, status: Post["status"]) =>
    (await confirm(status === "published"
      ? { title: "Remove from this list?", body: "This only clears it from InstaDM. The post itself stays, and a waiting YouTube video still goes public. Change that in YouTube Studio.", action: "Remove" }
      : { title: "Delete this post?", body: "It won't be posted, and its files are deleted. This can't be undone.", action: "Delete", danger: true })) && send({ action: "delete", id }, status === "published" ? "Removed" : "Post deleted");
  async function postNow(p: Post) {
    if (await confirm({ title: `Post this to ${isYouTube(p) ? "YouTube" : "Instagram"} now?`, body: isYouTube(p) ? `It goes public on ${info?.youtube.channel?.title ?? "your channel"} as soon as it's uploaded.` : `It goes public on ${data.account.ok ? "@" + data.account.username : "this account"} in about a minute.`, action: "Post now" })) {
      if (await send({ action: "publishNow", id: p.id }, "Posting now")) setTab("upcoming");
    }
  }
  const openNew = (day?: Date) => {
    const at = day && new Date(day.getFullYear(), day.getMonth(), day.getDate(), 19, 30);
    setForm({ wasScheduled: false, start: { kind: "post", files: [], caption: "", shareToFeed: true, automationId: null, at: at && at.getTime() > Date.now() ? at.toISOString() : null } });
  };
  const open = (p: Post) => {
    if (p.status === "published") {
      if (p.permalink) window.open(p.permalink, "_blank", "noopener");
      return;
    }
    if (p.status === "publishing") return void toast.show("This post is going out right now");
    const { id, platform, title, madeForKids, aiContent, kind, files, caption, at, shareToFeed, automationId } = p;
    setForm({ wasScheduled: p.status === "scheduled", start: { id, platform, title, madeForKids, aiContent, kind, files, caption, at, shareToFeed, automationId } });
  };

  // "Create → Post" from anywhere lands here.
  const loaded = Boolean(info);
  useEffect(() => {
    if (!composing || !loaded) return;
    openNew();
    compose(false);
  }, [composing, loaded]);

  const posts = info?.posts ?? [];
  const inTab = (t: Tab) => posts.filter((p) => tabOf(p) === t);
  const rows = inTab(tab).sort((a, b) => (tab === "upcoming" ? sortTime(a) - sortTime(b) : sortTime(b) - sortTime(a)));
  const days = new Map<string, Post[]>();
  for (const p of rows) {
    const key = sortTime(p) ? dayName(sortTime(p)) : "No date yet";
    days.set(key, [...(days.get(key) ?? []), p]);
  }
  const timerLate = info && (!info.lastTick || Date.now() - Date.parse(info.lastTick) > HOUR);

  return (
    <>
      <PageHeader title="Schedule" description="Plan Instagram posts and YouTube videos. They go out by themselves." actions={<Button className="max-lg:hidden" leadingIcon={RiAddLine} isDisabled={!info} onPress={() => openNew()}>Schedule a post</Button>} />
      {error && <Alert tone="danger" title="Couldn't load your schedule" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}
      {info && !info.uploads && (
        <Alert tone="warning" title="Connect file storage to upload photos and videos">
          {data.owner ? "In Vercel, open your project, then Storage → Create → Blob. Choose Public access and add the read-write token, then redeploy. Until then you can only use direct links to files, not Google Drive." : "Ask the owner of this InstaDM to connect it. Until then you can only use direct links to files, not Google Drive."}
        </Alert>
      )}
      {timerLate && inTab("upcoming").length > 0 && (
        <Alert tone="warning" title="The automatic timer hasn't checked in">
          {info.lastTick ? `It last ran ${dayName(Date.parse(info.lastTick)).toLowerCase()} at ${timeOf(info.lastTick)}.` : "It starts within 30 minutes of a new deployment."} Posts due in the next half hour still go out; later ones need the timer.
        </Alert>
      )}
      {!info && !error && <Skeleton className="h-96" />}
      {info && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {view === "list" ? (
              <div className="max-w-full overflow-x-auto">
                <Segmented label="Show" value={tab} onChange={setTab} options={([["upcoming", "Upcoming"], ["draft", "Drafts"], ["published", "Posted"], ["failed", "Failed"]] as const).filter(([id]) => id !== "failed" || tab === "failed" || inTab(id).length > 0).map(([id, label]) => ({ id, label: <>{label}<Count>{inTab(id).length}</Count></> }))} />
              </div>
            ) : <span />}
            <div className="hidden md:block"><Segmented label="View" value={view} onChange={setView} options={[{ id: "list", label: "List" }, { id: "month", label: "Calendar" }]} /></div>
          </div>
          {view === "month" ? <Month posts={posts} onOpen={open} onNew={openNew} /> : rows.length ? (
            [...days].map(([day, list]) => (
              <section key={day} className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-semibold">{day}</h2>
                <Card><ul className="divide-y">{list.map((p) => <Row key={p.id} p={p} onOpen={() => open(p)} onNow={() => postNow(p)} onRemove={() => remove(p.id, p.status)} />)}</ul></Card>
              </section>
            ))
          ) : <EmptyState icon={RiCalendarScheduleLine} title={EMPTY[tab][0]} description={EMPTY[tab][1]} actions={tab === "upcoming" && <Button onPress={() => openNew()}>Schedule a post</Button>} />}
        </>
      )}
      {form && info && (
        <PostForm start={form.start} wasScheduled={form.wasScheduled} uploads={info.uploads} channel={info.youtube.channel} onConnect={() => setConnecting(true)} onClose={() => setForm(null)}
          save={async (list, draft) => {
            const ok = await send({ action: "save", posts: list.map((d) => ({ ...d, draft })) }, draft ? "Draft saved" : list.length > 1 ? "Scheduled for Instagram and YouTube" : "Post scheduled");
            if (ok) setTab(draft ? "draft" : "upcoming");
            return ok;
          }}
          remove={async () => Boolean(form.start.id && (await remove(form.start.id, "draft")))}
          discardFiles={(urls) => void api("/api/schedule", { body: { account, action: "discardFiles", urls } }).catch(() => {})} />
      )}
      {connecting && info && <ConnectYouTube accountId={info.accountId} name={data.account.ok ? "@" + data.account.username : "this account"} ready={info.youtube.ready} onClose={() => setConnecting(false)} />}
    </>
  );
}

function Row({ p, onOpen, onNow, onRemove }: { p: Post; onOpen: () => void; onNow: () => void; onRemove: () => void }) {
  const { data, media } = useStore();
  const auto = p.automationId && data.automations.find((a) => a.id === p.automationId);
  const posting = p.status === "publishing" || (p.status === "scheduled" && Date.parse(p.at!) <= Date.now());
  const name = p.title || p.caption || typeName(p);
  const waiting = isWaiting(p);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {p.status === "published" && !isYouTube(p) ? <Cover media={media.items.find((m) => m.id === p.mediaId)} className="h-16 w-12 rounded-md" /> : <Thumb file={p.status === "published" ? { url: "", type: "video" } : p.files[0]} className="h-16 w-12 rounded-md" />}
      <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
        <p className="line-clamp-2 font-medium text-fg wrap-anywhere">{name}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {sortTime(p) > 0 && <span className="text-sm text-fg-2">{timeOf(new Date(sortTime(p)).toISOString())}</span>}
          <Badge>{typeName(p)}</Badge>
          {posting && <Badge tone="accent">{isYouTube(p) ? "Uploading" : "Posting now"}</Badge>}
          {waiting && <Badge tone="good">Uploaded, goes public then</Badge>}
          {auto && <Badge><RiFlashlightLine aria-hidden className="size-3" /><span className="truncate">{auto.name}</span></Badge>}
        </div>
      </div>
      <div className="ms-auto flex items-center gap-1">
        {p.status === "published" ? p.permalink && <Link href={p.permalink} target="_blank" rel="noopener" className="px-2 text-sm">View on {isYouTube(p) ? "YouTube" : "Instagram"}</Link>
          : p.status === "failed" ? <Button size="sm" variant="secondary" onPress={onNow}>Try again</Button>
          : !posting && <Button size="sm" variant="secondary" aria-label={`Edit ${name}`} onPress={onOpen}>Edit</Button>}
        {p.status !== "publishing" && (
          <MenuTrigger>
            <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${name}`} />
            <Menu onAction={(k) => (k === "edit" ? onOpen() : k === "now" ? onNow() : onRemove())}>
              {p.status === "failed" && <MenuItem id="edit" icon={RiEditLine}>Edit</MenuItem>}
              {["scheduled", "draft"].includes(p.status) && <MenuItem id="now" icon={RiSendPlaneLine}>Post now</MenuItem>}
              {p.status !== "published" && <MenuSeparator />}
              <MenuItem id="delete" icon={RiDeleteBinLine} danger>{p.status === "published" ? "Remove from list" : "Delete"}</MenuItem>
            </Menu>
          </MenuTrigger>
        )}
      </div>
      {p.error && <p className={`basis-full text-sm wrap-anywhere ${p.status === "failed" ? "text-bad" : "text-fg-2"}`}>{p.status === "failed" ? p.error : `Trying again: ${p.error}`}</p>}
    </li>
  );
}
