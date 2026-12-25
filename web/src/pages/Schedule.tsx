import { useCallback, useEffect, useRef, useState } from "react";
import { RiAddLine, RiAlertLine, RiCalendarScheduleLine, RiFlashlightLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { Count, Cover, PageHeader } from "../components/common";
import { brandLabel } from "../lib";
import { useStore } from "../store";
import { keepSchedule, lastSchedule } from "../schedule/ComingUp";
import { Month } from "../schedule/Month";
import { Week } from "../schedule/Week";
import { PostingOrder } from "../schedule/PostingOrder";
import { PostingTimes } from "../schedule/PostingTimes";
import { Reschedule } from "../schedule/Reschedule";
import { PostMenu, canRepeat, editable, type PostActions } from "../schedule/PostMenu";
import { fills, freeSlots, slotOn } from "../schedule/slots";
import { PostForm, type Targets } from "../schedule/PostForm";
import { ConnectYouTube } from "../schedule/YouTube";
import { Thumb } from "../schedule/Thumb";
import { PlatformChip } from "../schedule/PlatformChip";
import { PLATFORM, bundleFile, bundleName, bundleTime, bundles, isOpen, isWaiting, isYouTube, platformOf, timeOf, toCopy, toDraft, typeName, type Bundle, type PostDraft, type PostFile, type ScheduleData } from "../schedule/types";
import { Alert, Badge, Button, Card, EmptyState, Segmented, Skeleton, toast } from "../ui";

type Tab = "upcoming" | "draft" | "published" | "failed";
// A failed half needs attention first, then whatever is still to come.
const tabOf = (b: Bundle): Tab =>
  b.some((p) => p.status === "failed") ? "failed" : b.some((p) => ["scheduled", "publishing"].includes(p.status) || isWaiting(p)) ? "upcoming" : b.some((p) => p.status === "draft") ? "draft" : "published";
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
  const { data, change, reload, confirm, loadMedia, composing, compose } = useStore();
  const account = data.accountId;
  const brand = data.accounts.find((a) => a.id === account);
  const [info, setInfo] = useState(() => lastSchedule(account));
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("upcoming");
  const [view, setView] = useState<"week" | "list" | "month">("week");
  const [form, setForm] = useState<{ start: PostDraft; wasScheduled: boolean; from?: Bundle; again?: { to: Targets; noFiles: boolean } } | null>(null);
  const [timeFor, setTimeFor] = useState<Bundle | null>(null);
  const copying = useRef(false);
  const [connecting, setConnecting] = useState(false);
  const [timing, setTiming] = useState(false);
  const [reordering, setReordering] = useState(false);
  const published = useRef<number | null>(null);
  const changes = useRef(0);

  const show = useCallback((next: ScheduleData) => {
    const n = next.posts.filter((p) => p.status === "published").length;
    // Something just went out: its reel and auto-DM are new too.
    if (published.current !== null && n > published.current) {
      void reload().catch(() => {});
      loadMedia();
    }
    published.current = n;
    setInfo(next);
    keepSchedule(next);
    setError("");
  }, [reload, loadMedia]);

  const load = useCallback(async () => {
    if (!account) return;
    const before = changes.current;
    try {
      const next = await api<ScheduleData>(`/api/schedule?account=${encodeURIComponent(account)}`);
      if (changes.current === before) show(next); // a change since then brought newer posts
    } catch (e) {
      setError(errorText(e));
    }
  }, [account, show]);
  useEffect(() => { void load(); }, [load]);

  // Follow along while a post is about to go out.
  const soon = info?.posts.some((p) => p.status === "publishing" || (p.status === "scheduled" && Date.parse(p.at!) < Date.now() + 60_000)) ?? false;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void load(); }, soon ? 6000 : 60_000);
    return () => clearInterval(timer);
  }, [soon, load]);

  async function send(body: { action: string } & Record<string, unknown>, done?: string) {
    try {
      const next = await api<ScheduleData>("/api/schedule", { body: { account, ...body } });
      changes.current++;
      show(next);
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
      return false;
    }
  }
  const remove = async (b: Bundle) => {
    const ids = b.filter((p) => p.status !== "publishing").map((p) => p.id), finished = b.every((p) => p.status === "published");
    return (await confirm(finished
      ? { title: "Remove from this list?", body: "This only clears it from InstaDM. The post itself stays, and a waiting YouTube video still goes public. Change that in YouTube Studio.", action: "Remove" }
      : { title: "Delete this post?", body: b.some((p) => p.status === "published") ? `The part already on ${b.filter((p) => p.status === "published").map((p) => PLATFORM[platformOf(p)]).join(" and ")} stays there. The rest won't be posted, and its files are deleted.` : `It won't be posted${b.length > 1 ? " to Instagram or YouTube" : ""}, and its files are deleted. This can't be undone.`, action: "Delete", danger: true })) && send({ action: "delete", ids }, finished ? "Removed" : "Post deleted");
  };
  async function postNow(b: Bundle) {
    // After a failure, only the failed half is sent again.
    const failed = b.filter((p) => p.status === "failed"), list = failed.length ? failed : b.filter(isOpen);
    const where = list.map((p) => (isYouTube(p) ? info?.youtube.channel?.title ?? "your YouTube channel" : data.account.ok ? "@" + data.account.username : "Instagram"));
    if (await confirm({ title: `Post this to ${list.map((p) => PLATFORM[platformOf(p)]).join(" and ")} now?`, body: `It goes public on ${where.join(" and ")} as soon as it's ready, usually within a few minutes.`, action: "Post now" })) {
      if (await send({ action: "publishNow", ids: list.map((p) => p.id) }, "Posting now")) setTab("upcoming");
    }
  }
  const times = data.settings.postingTimes;
  const openNew = (at: Date | undefined = freeSlots(times, bundles(info?.posts ?? []), 1)[0]) => {
    setForm({ wasScheduled: false, start: { ids: {}, done: [], kind: "post", files: [], caption: "", shareToFeed: true, automationId: null, at: at && at.getTime() > Date.now() ? at.toISOString() : null } });
  };
  // A day in the month view: its first free posting time, or its last one.
  const openDay = (day: Date) => {
    const slots = times.map((t) => slotOn(day, t)).filter((s) => s.getTime() > Date.now());
    openNew(slots.find((s) => !posts.some((b) => fills(b, s))) ?? slots.at(-1) ?? new Date(Date.now() + HOUR));
  };
  const move = (b: Bundle, at: Date) => {
    const iso = at.toISOString(), draft = b.every((p) => p.status === "draft");
    // An unfinished draft needs its form first, already set to that time.
    if (draft && (!bundleFile(b) || b.some((p) => isYouTube(p) && !p.title))) return setForm({ from: b, wasScheduled: false, start: { ...toDraft(b), at: iso } });
    const before = info, day = dayName(at.getTime());
    // Show it in its new place at once; put it back if that's refused.
    setInfo((x) => x && { ...x, posts: x.posts.map((p) => (b.some((q) => q.id === p.id) ? { ...p, at: iso, status: "scheduled" as const } : p)) });
    void send({ action: "save", posts: b.map((p) => ({ ...p, at: iso, draft: false })) }, `${draft ? "Scheduled for" : "Moved to"} ${/^To/.test(day) ? day.toLowerCase() : day} at ${timeOf(iso)}`).then((ok) => { if (!ok) setInfo(before); });
  };
  // Two posts trade times. The server changes both, or neither.
  const swap = async (b: Bundle, other: Bundle) => {
    const before = info, [mine, theirs] = [b[0].at, other[0].at];
    const ids = (x: Bundle) => x.map((p) => p.id);
    setReordering(true);
    setInfo((x) => x && { ...x, posts: x.posts.map((p) => (ids(b).includes(p.id) ? { ...p, at: theirs } : ids(other).includes(p.id) ? { ...p, at: mine } : p)) });
    if (!(await send({ action: "swap", first: ids(b), second: ids(other) }))) setInfo(before);
    setReordering(false);
  };
  const takeOut = async (b: Bundle) => {
    setReordering(true);
    await send({ action: "save", posts: editable(b).map((p) => ({ ...p, at: null, draft: true })) }, "Moved to drafts. It won't be posted until you schedule it");
    setReordering(false);
  };
  // Posted already: its files may be gone from here, and are then copied back from Instagram.
  const withFiles = async (b: Bundle, use: (files: PostFile[]) => unknown) => {
    if (copying.current) return;
    copying.current = true;
    if (!bundleFile(b)) toast.show("Getting the file back from Instagram", { description: "This can take a minute." });
    try {
      await use((await api<{ files: PostFile[] }>("/api/upload", { body: { account, again: b.map((p) => p.id) } })).files);
    } catch (e) {
      toast.error("That didn't work", { description: errorText(e) });
    } finally {
      copying.current = false;
    }
  };
  const again = (b: Bundle) => withFiles(b, (files) => setForm({
    wasScheduled: false, start: toCopy(b, files, freeSlots(times, posts, 1)[0]?.toISOString() ?? null), again: { to: { instagram: b.some((p) => !isYouTube(p)), youtube: b.some(isYouTube) }, noFiles: !files.length },
  }));
  const toDrafts = (b: Bundle) => !canRepeat(b) ? takeOut(b) : withFiles(b, (files) =>
    send({ action: "save", posts: b.map(({ platform, title, madeForKids, aiContent, kind, caption, shareToFeed, automationId }) => ({ platform, title, madeForKids, aiContent, kind, caption, shareToFeed, automationId, files, at: null, draft: true })) }, files.length ? "Copied to drafts" : "Copied to drafts. Add its file again before you schedule it"));
  const open = (b: Bundle) => {
    if (b.some(isOpen)) return setForm({ from: b, wasScheduled: b.some((p) => p.status === "scheduled"), start: toDraft(b) });
    if (b.some((p) => p.status === "publishing")) return void toast.show("This post is going out right now");
    const link = b.find((p) => p.permalink)?.permalink;
    if (link) window.open(link, "_blank", "noopener");
  };

  // "Create → Post" from anywhere lands here.
  const loaded = Boolean(info);
  useEffect(() => {
    if (!composing || !loaded) return;
    openNew();
    compose(false);
  }, [composing, loaded]);

  const posts = bundles(info?.posts ?? []);
  const inTab = (t: Tab) => posts.filter((b) => tabOf(b) === t);
  const rows = inTab(tab).sort((a, b) => (tab === "upcoming" ? bundleTime(a) - bundleTime(b) : bundleTime(b) - bundleTime(a)));
  const days = new Map<string, Bundle[]>();
  for (const b of rows) {
    const key = bundleTime(b) ? dayName(bundleTime(b)) : "No date yet";
    days.set(key, [...(days.get(key) ?? []), b]);
  }
  const actions: PostActions = { onOpen: open, onNow: (b) => void postNow(b), onTime: (b) => setTimeFor(editable(b)), onDraft: (b) => void toDrafts(b), onAgain: (b) => void again(b), onRemove: (b) => void remove(b) };
  const timerLate = info && (!info.lastTick || Date.now() - Date.parse(info.lastTick) > HOUR);

  return (
    <>
      <PageHeader title="Schedule" description={`Schedule once, and it goes out on Instagram and YouTube${brand ? ` for ${brandLabel(brand)}` : ""} by itself.`} actions={<Button className="max-lg:hidden" leadingIcon={RiAddLine} isDisabled={!info} onPress={() => openNew()}>Schedule a post</Button>} />
      {error && <Alert tone="danger" title="Couldn't load your schedule" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}
      {info && !info.uploads && (
        <Alert tone="warning" title="Connect file storage to upload photos and videos">
          {data.owner ? "Make a private Backblaze B2 bucket and a key. In Vercel, add B2_ENDPOINT, B2_BUCKET, B2_KEY_ID and B2_APPLICATION_KEY, then redeploy. Until then you can only post to Instagram, from a direct link to a file. YouTube and Google Drive need it." : "Ask the owner of this InstaDM to connect it. Until then you can only post to Instagram, from a direct link to a file."}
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
            ) : inTab("failed").length > 0 ? (
              <Button size="sm" variant="secondary" leadingIcon={RiAlertLine} onPress={() => { setView("list"); setTab("failed"); }}>{inTab("failed").length === 1 ? "1 post failed" : `${inTab("failed").length} posts failed`}</Button>
            ) : <span />}
            <Segmented label="View" value={view} onChange={setView} options={[{ id: "week", label: "Week" }, { id: "month", label: "Month" }, { id: "list", label: "List" }]} />
          </div>
          {view === "week" ? <Week posts={posts} times={times} onNew={openNew} onMove={move} onTimes={() => setTiming(true)} {...actions} /> : view === "month" ? <div className="max-md:overflow-x-auto"><div className="max-md:min-w-2xl"><Month posts={posts} onOpen={open} onNew={openDay} /></div></div> : rows.length ? (
            [...days].map(([day, list]) => (
              <section key={day} className="flex flex-col gap-2">
                <h2 className="font-display text-lg font-semibold">{day}</h2>
                <Card><ul className="divide-y">{list.map((b) => <Row key={b[0].id} b={b} {...actions} />)}</ul></Card>
              </section>
            ))
          ) : <EmptyState icon={RiCalendarScheduleLine} title={EMPTY[tab][0]} description={EMPTY[tab][1]} actions={tab === "upcoming" && <Button onPress={() => openNew()}>Schedule a post</Button>} />}
          {view !== "list" && <PostingOrder posts={inTab("upcoming").sort((a, b) => bundleTime(a) - bundleTime(b))} dayName={dayName} busy={reordering} onOpen={open} onSwap={(b, other) => void swap(b, other)} onTakeOut={(b) => void takeOut(b)} />}
        </>
      )}
      {form && info && (
        <PostForm start={form.start} wasScheduled={form.wasScheduled} again={form.again} uploads={info.uploads} channel={info.youtube.channel} slots={freeSlots(times, posts, 3)} onConnect={() => setConnecting(true)} onClose={() => setForm(null)}
          save={async (list, gone, draft) => {
            const ok = await send({ action: "save", posts: list.map((d) => ({ ...d, draft })), remove: gone }, draft ? "Draft saved" : list.length > 1 ? "Scheduled for Instagram and YouTube" : "Post scheduled");
            if (ok) setTab(draft ? "draft" : "upcoming");
            return ok;
          }}
          remove={async () => Boolean(form.from && (await remove(form.from)))}
          discardFiles={(urls) => void api("/api/schedule", { body: { account, action: "discardFiles", urls } }).catch(() => {})} />
      )}
      {timeFor && <Reschedule b={timeFor} slots={freeSlots(times, posts, 4)} onSave={(at) => move(timeFor, at)} onClose={() => setTimeFor(null)} />}
      {timing && <PostingTimes times={times} save={(postingTimes) => change({ action: "saveSettings", settings: { postingTimes } }, "Posting times saved")} onClose={() => setTiming(false)} />}
      {connecting && info && <ConnectYouTube accountId={info.accountId} name={brand ? brandLabel(brand) : "this brand"} ready={info.youtube.ready} onClose={() => setConnecting(false)} />}
    </>
  );
}

function Row({ b, ...actions }: PostActions & { b: Bundle }) {
  const { onOpen, onNow, onAgain } = actions;
  const { data, media } = useStore();
  const ig = b.find((p) => !isYouTube(p));
  const auto = ig?.automationId && data.automations.find((a) => a.id === ig.automationId);
  const name = bundleName(b), time = bundleTime(b);
  const open = editable(b);
  const failed = open.some((p) => p.status === "failed");
  const finished = b.every((p) => p.status === "published");
  const cover = finished && ig && media.items.find((m) => m.id === ig.mediaId);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {cover ? <Cover media={cover} className="h-16 w-12 rounded-md" /> : <Thumb file={bundleFile(b) ?? (finished ? { url: "", type: "video" } : undefined)} className="h-16 w-12 rounded-md" />}
      <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
        <p className="line-clamp-2 font-medium text-fg wrap-anywhere">{name}</p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {time > 0 && <span className="text-sm text-fg-2">{timeOf(new Date(time).toISOString())}</span>}
          {b.map((p) => <PlatformChip key={p.id} p={p} />)}
          {ig && typeName(ig) !== "Post" && <Badge>{typeName(ig)}</Badge>}
          {auto && <Badge><RiFlashlightLine aria-hidden className="size-3" /><span className="truncate">{auto.name}</span></Badge>}
        </div>
      </div>
      <div className="ms-auto flex items-center gap-1">
        {failed ? <Button size="sm" variant="secondary" onPress={() => onNow(b)}>Try again</Button> : open.length > 0 && <Button size="sm" variant="secondary" aria-label={`Edit ${name}`} onPress={() => onOpen(b)}>Edit</Button>}
        {canRepeat(b) && <Button size="sm" variant="secondary" aria-label={`Post ${name} again`} onPress={() => onAgain(b)}>Post again</Button>}
        <PostMenu b={b} {...actions} />
      </div>
      {b.filter((p) => p.error).map((p) => <p key={p.id} className={`basis-full text-sm wrap-anywhere ${p.status === "failed" ? "text-bad" : "text-fg-2"}`}>{PLATFORM[platformOf(p)]}: {p.status === "failed" ? p.error : `trying again. ${p.error}`}</p>)}
    </li>
  );
}
