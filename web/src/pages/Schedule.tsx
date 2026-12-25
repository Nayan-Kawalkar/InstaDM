import { useCallback, useEffect, useRef, useState } from "react";
import { RiAddLine, RiCalendarScheduleLine, RiDeleteBinLine, RiEditLine, RiFlashlightLine, RiMore2Fill, RiSendPlaneLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { Count, Cover, PageHeader } from "../components/common";
import { useStore } from "../store";
import { Month } from "../schedule/Month";
import { PostForm } from "../schedule/PostForm";
import { ConnectYouTube } from "../schedule/YouTube";
import { Thumb } from "../schedule/Thumb";
import { PlatformChip } from "../schedule/PlatformChip";
import { PLATFORM, bundleFile, bundleName, bundleTime, bundles, isOpen, isWaiting, isYouTube, platformOf, timeOf, toDraft, typeName, type Bundle, type Post, type PostDraft, type ScheduleData } from "../schedule/types";
import { Alert, Badge, Button, Card, EmptyState, Menu, MenuItem, MenuSeparator, MenuTrigger, Segmented, Skeleton, toast } from "../ui";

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
  const { data, reload, confirm, loadMedia, composing, compose } = useStore();
  const account = data.accountId;
  const [info, setInfo] = useState<ScheduleData | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("upcoming");
  const [view, setView] = useState<"list" | "month">("list");
  const [form, setForm] = useState<{ start: PostDraft; wasScheduled: boolean; from?: Bundle } | null>(null);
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
  const soon = info?.posts.some((p) => p.status === "publishing" || (p.status === "scheduled" && Date.parse(p.at!) < Date.now() + 60_000)) ?? false;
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
  const openNew = (day?: Date) => {
    const at = day && new Date(day.getFullYear(), day.getMonth(), day.getDate(), 19, 30);
    setForm({ wasScheduled: false, start: { ids: {}, done: [], kind: "post", files: [], caption: "", shareToFeed: true, automationId: null, at: at && at.getTime() > Date.now() ? at.toISOString() : null } });
  };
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
  const timerLate = info && (!info.lastTick || Date.now() - Date.parse(info.lastTick) > HOUR);

  return (
    <>
      <PageHeader title="Schedule" description="Schedule once, and it goes out on Instagram and YouTube by itself." actions={<Button className="max-lg:hidden" leadingIcon={RiAddLine} isDisabled={!info} onPress={() => openNew()}>Schedule a post</Button>} />
      {error && <Alert tone="danger" title="Couldn't load your schedule" actions={<Button size="sm" onPress={load}>Try again</Button>}>{error}</Alert>}
      {info && !info.uploads && (
        <Alert tone="warning" title="Connect file storage to upload photos and videos">
          {data.owner ? "In Vercel, open your project, then Storage → Create → Blob. Choose Public access and add the read-write token, then redeploy. Until then you can only post to Instagram, from a direct link to a file. YouTube and Google Drive need it." : "Ask the owner of this InstaDM to connect it. Until then you can only post to Instagram, from a direct link to a file."}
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
                <Card><ul className="divide-y">{list.map((b) => <Row key={b[0].id} b={b} onOpen={() => open(b)} onNow={() => postNow(b)} onRemove={() => remove(b)} />)}</ul></Card>
              </section>
            ))
          ) : <EmptyState icon={RiCalendarScheduleLine} title={EMPTY[tab][0]} description={EMPTY[tab][1]} actions={tab === "upcoming" && <Button onPress={() => openNew()}>Schedule a post</Button>} />}
        </>
      )}
      {form && info && (
        <PostForm start={form.start} wasScheduled={form.wasScheduled} uploads={info.uploads} channel={info.youtube.channel} onConnect={() => setConnecting(true)} onClose={() => setForm(null)}
          save={async (list, gone, draft) => {
            const ok = await send({ action: "save", posts: list.map((d) => ({ ...d, draft })), remove: gone }, draft ? "Draft saved" : list.length > 1 ? "Scheduled for Instagram and YouTube" : "Post scheduled");
            if (ok) setTab(draft ? "draft" : "upcoming");
            return ok;
          }}
          remove={async () => Boolean(form.from && (await remove(form.from)))}
          discardFiles={(urls) => void api("/api/schedule", { body: { account, action: "discardFiles", urls } }).catch(() => {})} />
      )}
      {connecting && info && <ConnectYouTube accountId={info.accountId} name={data.account.ok ? "@" + data.account.username : "this account"} ready={info.youtube.ready} onClose={() => setConnecting(false)} />}
    </>
  );
}

function Row({ b, onOpen, onNow, onRemove }: { b: Bundle; onOpen: () => void; onNow: () => void; onRemove: () => void }) {
  const { data, media } = useStore();
  const ig = b.find((p) => !isYouTube(p));
  const auto = ig?.automationId && data.automations.find((a) => a.id === ig.automationId);
  const name = bundleName(b), time = bundleTime(b);
  const due = (p: Post) => p.status === "scheduled" && Date.parse(p.at!) <= Date.now();
  const open = b.filter((p) => isOpen(p) && !due(p));
  const failed = open.some((p) => p.status === "failed");
  const finished = b.every((p) => p.status === "published");
  const cover = finished && ig && media.items.find((m) => m.id === ig.mediaId);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {cover ? <Cover media={cover} className="h-16 w-12 rounded-md" /> : <Thumb file={finished ? { url: "", type: "video" } : bundleFile(b)} className="h-16 w-12 rounded-md" />}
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
        {failed ? <Button size="sm" variant="secondary" onPress={onNow}>Try again</Button> : open.length > 0 && <Button size="sm" variant="secondary" aria-label={`Edit ${name}`} onPress={onOpen}>Edit</Button>}
        {b.some((p) => p.status !== "publishing") && (
          <MenuTrigger>
            <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiMore2Fill} aria-label={`More actions for ${name}`} />
            <Menu onAction={(k) => (k === "edit" ? onOpen() : k === "now" ? onNow() : onRemove())}>
              {failed && <MenuItem id="edit" icon={RiEditLine}>Edit</MenuItem>}
              {!failed && open.length > 0 && <MenuItem id="now" icon={RiSendPlaneLine}>Post now</MenuItem>}
              {open.length > 0 && <MenuSeparator />}
              <MenuItem id="delete" icon={RiDeleteBinLine} danger>{finished ? "Remove from list" : "Delete"}</MenuItem>
            </Menu>
          </MenuTrigger>
        )}
      </div>
      {b.filter((p) => p.error).map((p) => <p key={p.id} className={`basis-full text-sm wrap-anywhere ${p.status === "failed" ? "text-bad" : "text-fg-2"}`}>{PLATFORM[platformOf(p)]}: {p.status === "failed" ? p.error : `trying again. ${p.error}`}</p>)}
    </li>
  );
}
