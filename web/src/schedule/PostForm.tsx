import { useEffect, useRef, useState } from "react";
import { fromDate, getLocalTimeZone, now as nowIn } from "@internationalized/date";
import { RiArrowLeftSLine, RiArrowRightSLine, RiCloseLine, RiDeleteBinLine, RiInstagramLine, RiUploadCloud2Line, RiYoutubeLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { useStore } from "../store";
import { Thumb } from "./Thumb";
import { FileProblem, uploadFile, type Use } from "./upload";
import { PLATFORM, timeOf, typeName, type Channel, type Platform, type Post, type PostDraft, type PostFile } from "./types";
import { DateTimePicker } from "../ui/date";
import { Alert, Button, Checkbox, Disclosure, Input, ProgressBar, Segmented, Select, Switch, Textarea, Workspace, cx } from "../ui";

const MAX_FILES = 10;
const ZONE = getLocalTimeZone();
const zoneName = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? ZONE;

// The next few times worth offering, skipping any that have passed.
function quickTimes() {
  const at = (days: number, h: number, m: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(h, m, 0, 0);
    return d;
  };
  return [["Today", at(0, 19, 30)], ["Tomorrow", at(1, 9, 0)], ["Tomorrow", at(1, 19, 30)]]
    .filter(([, d]) => (d as Date).getTime() > Date.now() + 5 * 60_000)
    .map(([day, d]) => ({ label: `${day}, ${timeOf((d as Date).toISOString())}`, iso: (d as Date).toISOString() }));
}

type Targets = Record<Platform, boolean>;
/** A YouTube title from the caption, until someone writes their own. */
const titleFrom = (caption: string) => caption.split("\n").find((l) => l.trim())?.replace(/[<>]/g, "").replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, "").trim().slice(0, 100) ?? "";

function problems(d: PostDraft, to: Targets) {
  const e: string[] = [];
  if (!to.instagram && !to.youtube) e.push("Choose where to post: Instagram, YouTube or both.");
  if (to.youtube && (d.files.length > 1 || d.files.some((f) => f.type !== "video"))) e.push("YouTube takes one video. Remove the other files, or post to Instagram only.");
  if (to.youtube && !d.title?.trim()) e.push("Add a title for YouTube.");
  if (to.youtube && /[<>]/.test((d.title ?? "") + d.caption)) e.push("YouTube doesn't allow < or > in the title or description.");
  if (!d.files.length) e.push("Add a photo or video.");
  if (to.instagram && d.kind === "story" && d.files.length > 1) e.push("A story can have one photo or video. Remove the others.");
  if (!d.at) e.push("Choose a date and time.");
  else if (Date.parse(d.at) < Date.now() - 60_000) e.push("That time has already passed. Choose a later one.");
  if (to.instagram && d.caption.length > 2200) e.push("Instagram captions can be up to 2,200 characters.");
  if (to.instagram && (d.caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) e.push("Instagram allows up to 30 hashtags.");
  return e;
}

interface Props {
  start: PostDraft;
  wasScheduled: boolean;
  uploads: boolean;
  channel: Channel | null;
  onConnect: () => void;
  /** `remove` has the saved halves for platforms that were unticked. */
  save: (posts: Partial<Post>[], remove: string[], asDraft: boolean) => Promise<boolean>;
  remove: () => Promise<boolean>;
  discardFiles: (urls: string[]) => void;
  onClose: () => void;
}

export function PostForm({ start, wasScheduled, uploads, channel, onConnect, save, remove, discardFiles, onClose }: Props) {
  const { data, confirm } = useStore();
  const [d, setD] = useState(start);
  const editing = Object.keys(start.ids).length > 0;
  const canYouTube = Boolean((channel && uploads) || start.ids.youtube) && !start.done.includes("youtube");
  // A new post goes to both unless someone says otherwise.
  const [want, setWant] = useState<Targets>(editing ? { instagram: Boolean(start.ids.instagram), youtube: Boolean(start.ids.youtube) } : { instagram: true, youtube: canYouTube });
  const [ownTitle, setOwnTitle] = useState(Boolean(start.title));
  const title = ownTitle ? (d.title ?? "") : titleFrom(d.caption);
  const story = want.instagram && d.kind === "story";
  // YouTube takes one video. Photos, carousels and stories go to Instagram only.
  const skipped = want.instagram && want.youtube && (story ? "Stories only go to Instagram." : d.files.length > 1 || d.files.some((f) => f.type !== "video") ? "YouTube takes one video, so this goes to Instagram only." : "");
  const to: Targets = { instagram: want.instagram, youtube: want.youtube && !skipped };
  const use: Use = story ? "story" : to.instagram ? "post" : "youtube";
  const maxFiles = story || !want.instagram ? 1 : MAX_FILES;
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "draft" | "schedule">("");
  const [uploading, setUploading] = useState<{ name: string; percent?: number } | null>(null);
  const [over, setOver] = useState(false);
  const [link, setLink] = useState({ url: "", type: "video" as PostFile["type"] });
  const picker = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const abort = useRef(new AbortController());
  const uploaded = useRef<string[]>([]); // by this form, so they can be cleaned up
  const set = (patch: Partial<PostDraft>) => setD((x) => ({ ...x, ...patch }));
  const isVideo = d.files.length === 1 && d.files[0].type === "video";
  const [startWant] = useState(want);
  const dirty = Boolean(uploading) || want.instagram !== startWant.instagram || want.youtube !== startWant.youtube || JSON.stringify(d) !== JSON.stringify(start);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const show = (list: string[]) => {
    setErrors(list);
    if (list.length) requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  };

  async function add(list: FileList | File[]) {
    if (uploading) return;
    const files = [...list].slice(0, maxFiles - d.files.length);
    const failed: string[] = [];
    if (files.length < list.length) failed.push(!want.instagram ? "YouTube takes one video at a time." : story ? "A story can have one photo or video." : `A post can have up to ${MAX_FILES} photos and videos.`);
    for (const f of files) {
      if (abort.current.signal.aborted) return;
      setUploading({ name: f.name, percent: 0 });
      let going = true; // the last progress report can arrive after the upload is done
      try {
        const done = await uploadFile(f, data.accountId!, use, (percent) => going && setUploading({ name: f.name, percent }), abort.current.signal);
        uploaded.current.push(done.url);
        if (abort.current.signal.aborted) return discardFiles([done.url]);
        setD((x) => ({ ...x, files: [...x.files, done] }));
      } catch (e) {
        if (abort.current.signal.aborted) return;
        failed.push(e instanceof FileProblem ? e.message : `${f.name} didn't upload: ${errorText(e)}`);
      } finally {
        going = false;
      }
    }
    setUploading(null);
    show(failed);
  }

  async function addLink() {
    const url = link.url.trim();
    if (!/^https:\/\/[^\s.]+\.[^\s]+$/i.test(url)) return show(["The link must start with https://"]);
    let file: PostFile = { url, type: link.type };
    if (/^https:\/\/(drive|docs|drive\.usercontent)\.google\.com\//i.test(url)) {
      setUploading({ name: "Copying from Google Drive" });
      try {
        file = (await api<{ file: PostFile }>("/api/upload", { body: { account: data.accountId, url, use } })).file;
      } catch (e) {
        if (!abort.current.signal.aborted) show([errorText(e)]);
        return;
      } finally {
        setUploading(null);
      }
      uploaded.current.push(file.url);
      if (abort.current.signal.aborted) return discardFiles([file.url]); // the form was closed meanwhile
    }
    setD((x) => ({ ...x, files: [...x.files, file] }));
    setLink({ ...link, url: "" });
    show([]);
  }

  const move = (i: number, by: number) => {
    const files = [...d.files];
    [files[i], files[i + by]] = [files[i + by], files[i]];
    set({ files });
  };
  const cleanUp = (keep: PostFile[]) => {
    const extra = uploaded.current.filter((u) => !keep.some((f) => f.url === u));
    if (extra.length) discardFiles(extra);
  };

  async function close() {
    if (busy) return;
    if (dirty && !(await confirm({ title: "Discard changes?", body: "Your edits to this post haven't been saved.", action: "Discard", danger: true }))) return;
    abort.current.abort();
    cleanUp(start.files);
    onClose();
  }
  async function submit(asDraft: boolean) {
    const list = asDraft ? [] : problems({ ...d, title }, to);
    show(list);
    if (list.length) return;
    if (asDraft && wasScheduled && !(await confirm({ title: "Turn this into a draft?", body: "It won't be posted until you schedule it again.", action: "Make it a draft" }))) return;
    setBusy(asDraft ? "draft" : "schedule");
    const { ids, done: _, ...shared } = d;
    const posts: Partial<Post>[] = [];
    if (to.instagram || !to.youtube) posts.push({ ...shared, platform: "instagram", id: ids.instagram });
    if (to.youtube) posts.push({ ...shared, title, platform: "youtube", kind: "post", id: ids.youtube });
    const remove = Object.values(ids).filter((id) => !posts.some((p) => p.id === id));
    if (await save(posts, remove, asDraft)) {
      cleanUp(d.files);
      onClose();
    } else setBusy("");
  }

  const autos = data.automations.filter((a) => a.scope === "media");
  const full = d.files.length >= maxFiles;

  return (
    <Workspace title={editing ? "Edit post" : "Schedule a post"} onClose={() => void close()}
        footer={
          <>
            {editing && <Button variant="tertiary" leadingIcon={RiDeleteBinLine} isDisabled={Boolean(busy)} onPress={async () => { if (await remove()) onClose(); }}>Delete</Button>}
            <Button variant="secondary" isDisabled={Boolean(uploading) || busy === "schedule"} isPending={busy === "draft"} onPress={() => submit(true)}>Save draft</Button>
            <Button isDisabled={Boolean(uploading) || busy === "draft"} isPending={busy === "schedule"} onPress={() => submit(false)}>Schedule</Button>
          </>
        }
      >
        <div ref={top} className="mx-auto grid max-w-5xl items-start gap-10 px-4 py-6 sm:px-8 sm:py-9 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex min-w-0 flex-col gap-7">
            {errors.length > 0 && <Alert tone="danger" title="Please check this" announce="assertive"><ul className="list-disc ps-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul></Alert>}
            <section aria-label="Where to post" className="flex flex-col gap-2.5">
              <h3 className="text-sm font-medium text-fg">Post to</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <PlatformBox id="instagram" name={data.account.ok ? "@" + data.account.username : "Not connected"} done={start.done.includes("instagram")} on={want.instagram} onChange={(instagram) => setWant({ ...want, instagram })} />
                <PlatformBox id="youtube" name={channel?.title ?? "Not connected"} done={start.done.includes("youtube")} on={to.youtube} isDisabled={!canYouTube || Boolean(skipped)} onChange={(youtube) => setWant({ ...want, youtube })} />
              </div>
              {skipped ? <p className="text-sm text-fg-2">{skipped}</p>
                : !start.done.includes("youtube") && (!channel ? <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2">Connect your channel to post to both at once. <Button size="xs" variant="secondary" onPress={onConnect}>Connect YouTube</Button></p>
                  : !uploads && <p className="text-sm text-fg-2">YouTube needs file storage. {data.owner ? "Connect Blob storage in Vercel, then you can post to both at once." : "Ask the owner of this InstaDM to connect it."}</p>)}
              {want.instagram && !data.account.ok && <Alert tone="warning" title="Instagram isn't connected">The Instagram post will fail unless you update the token in Accounts before it's due.</Alert>}
            </section>
            {want.instagram && <Segmented label="What to post" value={d.kind} onChange={(kind) => set({ kind })} options={[{ id: "post", label: "Post or reel" }, { id: "story", label: "Story" }]} />}

            <section aria-label="Photos and videos" className="flex flex-col gap-3">
              {d.files.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {d.files.map((f, i) => (
                    <li key={f.url + i} className="flex w-24 flex-col gap-1">
                      <Thumb file={f} className="aspect-4/5 w-full rounded-md" />
                      <span className="flex justify-between">
                        <span className="flex">
                          {d.files.length > 1 && <Button size="xs" iconOnly variant="tertiary" leadingIcon={RiArrowLeftSLine} aria-label={`Move file ${i + 1} earlier`} isDisabled={i === 0} onPress={() => move(i, -1)} />}
                          {d.files.length > 1 && <Button size="xs" iconOnly variant="tertiary" leadingIcon={RiArrowRightSLine} aria-label={`Move file ${i + 1} later`} isDisabled={i === d.files.length - 1} onPress={() => move(i, 1)} />}
                        </span>
                        <Button size="xs" iconOnly variant="tertiary" leadingIcon={RiCloseLine} aria-label={`Remove file ${i + 1}`} onPress={() => set({ files: d.files.filter((_, k) => k !== i) })} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {uploading ? (
                <div className="rounded-lg border bg-surface p-4"><ProgressBar label={uploading.percent === undefined ? uploading.name : `Uploading ${uploading.name}`} value={uploading.percent} hint={uploading.percent === undefined ? "Large videos can take a few minutes. Keep this page open." : undefined} /></div>
              ) : uploads && !full && (
                <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
                  className={cx("flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-9 text-center transition-colors", over ? "border-accent bg-accent-soft" : "border-line-strong")}>
                  <RiUploadCloud2Line aria-hidden className="size-6 text-fg-2" />
                  <p className="text-sm text-fg-2">{story ? "One photo, or a video up to 60 seconds." : use === "youtube" ? "One video, up to 500 MB. Vertical videos up to 3 minutes become Shorts." : want.youtube ? "One video goes to both: up to 15 minutes and 300 MB. Photos and carousels go to Instagram only." : "Photos, or a video up to 15 minutes and 300 MB. One video becomes a reel; several files become a carousel."}</p>
                  <Button size="sm" variant="secondary" onPress={() => picker.current?.click()}>{d.files.length ? "Add more" : "Choose files"}</Button>
                  <input ref={picker} type="file" hidden multiple={maxFiles > 1} accept={!want.instagram ? "video/mp4,video/quicktime,.mov,.mp4" : "image/*,video/mp4,video/quicktime,.mov,.mp4"} onChange={(e) => { if (e.target.files) void add(e.target.files); e.target.value = ""; }} />
                </div>
              )}
              {!full && !uploading && (
                <Disclosure title="Use a Google Drive or other link" defaultExpanded={!uploads || Boolean(link.url)}>
                  <div className="flex flex-col gap-3">
                    <Segmented label="Link type" value={link.type} onChange={(type) => setLink({ ...link, type })} options={[{ id: "video", label: "Video" }, { id: "image", label: "Photo (JPG)" }]} />
                    <div className="flex items-end gap-2">
                      <Input label="Google Drive link, or direct link to the file" type="url" placeholder="https://drive.google.com/file/d/…" className="min-w-0 flex-1" value={link.url} onChange={(url) => setLink({ ...link, url })} />
                      <Button variant="secondary" isDisabled={!link.url.trim()} onPress={addLink}>Add</Button>
                    </div>
                    <p className="text-sm text-fg-2">In Google Drive, set the file to “Anyone with the link” first. Any other link must open the file itself, and keep working until it's posted.</p>
                  </div>
                </Disclosure>
              )}
            </section>

            {!story && <Textarea label={to.instagram ? (to.youtube ? "Instagram caption and YouTube description" : "Caption") : "Description"} rows={5} maxLength={to.instagram ? 2200 : 5000} showCount placeholder="Write a caption, with #hashtags and @mentions" value={d.caption} onChange={(caption) => set({ caption })} />}
            {to.youtube && <Input label="YouTube title" maxLength={100} hint={ownTitle ? `${title.length}/100` : "Taken from the first line of your caption. Change it if you like."} value={title} onChange={(title) => { setOwnTitle(true); set({ title }); }} />}

            <section aria-label="When" className="flex flex-col gap-3">
              <DateTimePicker label={`Post at (${zoneName})`} value={d.at ? fromDate(new Date(d.at), ZONE) : null} minValue={nowIn(ZONE)} onChange={(v) => set({ at: v ? v.toDate().toISOString() : null })} />
              <div className="flex flex-wrap gap-2">{quickTimes().map((t) => <Button key={t.iso} size="xs" variant="secondary" onPress={() => set({ at: t.iso })}>{t.label}</Button>)}</div>
            </section>

            {to.youtube && (
              <section aria-label="YouTube options" className="flex flex-col gap-3">
                <Checkbox isSelected={Boolean(d.madeForKids)} onChange={(madeForKids) => set({ madeForKids })}>This video is made for kids</Checkbox>
                <Checkbox isSelected={Boolean(d.aiContent)} onChange={(aiContent) => set({ aiContent })}>It has realistic AI-made or altered people, voices or events</Checkbox>
              </section>
            )}
            {to.instagram && !story && (
              <section aria-label="Options" className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <span id="post-auto" className="text-sm font-medium text-fg">{to.youtube ? "Auto-DM for the Instagram post" : "Auto-DM for this post"}</span>
                <Select aria-labelledby="post-auto" value={d.automationId ?? "none"} onChange={(k) => set({ automationId: k === "none" ? null : k })} options={[{ id: "none", label: "None" }, ...autos.map((a) => ({ id: a.id!, label: a.name }))]} />
                </div>
                {d.automationId && <p className="-mt-2 text-sm text-fg-2">When the post goes out, this auto-DM starts working on it and is switched on.</p>}
                {isVideo && <Checkbox isSelected={d.shareToFeed} onChange={(shareToFeed) => set({ shareToFeed })}>Also show the reel in my feed</Checkbox>}
              </section>
            )}
          </div>
          <PostPreview d={{ ...d, title }} channel={to.instagram ? null : channel} />
        </div>
    </Workspace>
  );
}

function PlatformBox({ id, name, on, done, ...props }: { id: Platform; name: string; on: boolean; done: boolean; isDisabled?: boolean; onChange: (on: boolean) => void }) {
  const Icon = id === "youtube" ? RiYoutubeLine : RiInstagramLine;
  return (
    <div className={cx("flex items-center gap-3 rounded-lg px-4 py-3 ring-1 ring-inset", on ? "bg-accent-soft ring-accent" : "ring-line")}>
      <Icon aria-hidden className={cx("size-5 shrink-0", on ? "text-accent-fg" : "text-fg-2")} />
      <span className="min-w-0 flex-1"><span className="block font-medium text-fg">{PLATFORM[id]}</span><span className="block truncate text-sm text-fg-2">{done ? "Already sent" : name}</span></span>
      {!done && <Switch aria-label={`Post to ${PLATFORM[id]}`} isSelected={on} {...props} />}
    </div>
  );
}

function PostPreview({ d, channel }: { d: PostDraft; channel: Channel | null }) {
  const { data } = useStore();
  return (
    <aside aria-label="Preview" className="overflow-hidden rounded-xl border max-lg:mx-auto max-lg:w-full max-lg:max-w-72 lg:sticky lg:top-6">
      <div className="flex items-center justify-between px-4 py-3">
        <span className="truncate font-medium text-fg">{channel ? channel.title : data.account.ok ? "@" + data.account.username : "Your account"}</span>
        <span className="text-xs text-fg-2">{typeName({ ...d, platform: channel ? "youtube" : "instagram" })}</span>
      </div>
      <Thumb file={d.files[0]} controls className={`w-full ${d.kind === "story" || (d.files.length === 1 && d.files[0].type === "video") ? "aspect-9/16" : "aspect-4/5"}`} />
      {d.files.length > 1 && <p className="px-4 pt-3 text-xs text-fg-2">1 of {d.files.length}</p>}
      {channel && d.title && <p className="px-4 pt-3 font-medium text-fg wrap-anywhere">{d.title}</p>}
      {d.kind === "post" && <p className="line-clamp-6 px-4 py-3 text-sm whitespace-pre-wrap text-fg wrap-anywhere">{d.caption || <span className="text-fg-2">Your caption shows here</span>}</p>}
    </aside>
  );
}
