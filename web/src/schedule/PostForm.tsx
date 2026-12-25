import { useEffect, useRef, useState } from "react";
import { fromDate, getLocalTimeZone, now as nowIn } from "@internationalized/date";
import { RiArrowLeftSLine, RiArrowRightSLine, RiCloseLine, RiDeleteBinLine, RiInstagramLine, RiUploadCloud2Line, RiYoutubeLine } from "@remixicon/react";
import { api, errorText } from "../api";
import { brandLabel, duration, forSaving, withWords } from "../lib";
import { useStore } from "../store";
import { PostAutoDm, autoDmProblems, newAutoDm, type AutoDmMode } from "./PostAutoDm";
import { Preview } from "./Preview";
import { Thumb, viewable } from "./Thumb";
import { FileProblem, measure, uploadFile, type Use } from "./upload";
import type { Automation } from "../types";
import { PLATFORM, timeOf, type Channel, type Platform, type Post, type PostDraft, type PostFile } from "./types";
import { DateTimePicker } from "../ui/date";
import { Alert, Button, Checkbox, Disclosure, Input, ProgressBar, Segmented, Switch, Textarea, Workspace, cx } from "../ui";

const MAX_FILES = 20;
const ZONE = getLocalTimeZone();
const zoneName = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? ZONE;

export type Targets = Record<Platform, boolean>;
/** 100 characters at most, never cutting a word or an emoji in half. */
const fit = (s: string) => (s.length <= 100 ? s : s.slice(0, 101).replace(/\s+\S*$/, "").slice(0, 100).replace(/[\uD800-\uDBFF]$/, "").trim());
/** A YouTube title from the caption, until someone writes their own. */
const titleFrom = (caption: string) => fit(caption.split("\n").find((l) => l.trim())?.replace(/[<>]/g, "").replace(/(\s*#[\p{L}\p{M}\p{N}_]+)+\s*$/u, "").trim() ?? "");
const hashtags = (s: string) => (s.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).length;
const MB = 1024 * 1024;
const fileSize = (n: number) => (n < MB ? `${Math.max(1, Math.round(n / 1024))} KB` : `${Math.round(n / MB)} MB`);

function problems(d: PostDraft, to: Targets, description: string) {
  const e: string[] = [];
  if (!to.instagram && !to.youtube) e.push("Choose where to post: Instagram, YouTube or both.");
  if (to.youtube && (d.files.length > 1 || d.files.some((f) => f.type !== "video"))) e.push("YouTube takes one video. Remove the other files, or post to Instagram only.");
  if (to.youtube && !d.title?.trim()) e.push("Add a title for YouTube.");
  if (to.youtube && /[<>]/.test((d.title ?? "") + description)) e.push("YouTube doesn't allow < or > in the title or description.");
  if (to.youtube && description.length > 5000) e.push("YouTube descriptions can be up to 5,000 characters.");
  if (!d.files.length) e.push("Add a photo or video.");
  if (to.instagram && d.kind === "story" && d.files.length > 1) e.push("A story can have one photo or video. Remove the others.");
  if (to.instagram) d.files.forEach((f, i) => { const p = fileProblem(f, d.kind); if (p) e.push(d.files.length > 1 ? `File ${i + 1}: ${p}` : p); });
  if (!d.at) e.push("Choose a date and time.");
  else if (Date.parse(d.at) < Date.now() - 60_000) e.push("That time has already passed. Choose a later one.");
  if (to.instagram && d.kind === "post") {
    if (d.caption.length > 2200) e.push("Instagram captions can be up to 2,200 characters.");
    if (hashtags(d.caption) > 30) e.push(`Instagram allows up to 30 hashtags. You have ${hashtags(d.caption)}.`);
    if ((d.caption.match(/(^|\s)@[\w.]+/g) ?? []).length > 20) e.push("Instagram allows up to 20 @mentions.");
  }
  return e;
}
/** The file may have been added for something else, like a long video for a story. */
function fileProblem({ type, size = 0, seconds, width = 0, height = 0 }: PostFile, kind: PostDraft["kind"]) {
  if (type === "image") {
    if (size > 8 * MB) return "Instagram photos can be up to 8 MB.";
    return kind === "post" && height && (width / height < 0.795 || width / height > 1.915) ? "This photo is too tall or too wide for an Instagram post. Remove it and upload it here again, and white borders are added." : "";
  }
  const [mb, longest, name] = kind === "story" ? [100, 60, "Story videos"] : [300, 900, "Instagram videos"];
  if (size > mb * MB) return `${name} can be up to ${mb} MB. This one is ${fileSize(size)}.`;
  if (seconds === undefined) return "";
  return seconds < 3 ? "Instagram videos must be at least 3 seconds long." : seconds > longest + 1 ? `${name} can be up to ${longest === 60 ? "60 seconds" : "15 minutes"}. This one is ${duration(Math.round(seconds))}.` : "";
}
interface Props {
  start: PostDraft;
  wasScheduled: boolean;
  /** Set when a posted one goes out again: where it went, and whether its files are still there. */
  again?: { to: Targets; noFiles: boolean };
  uploads: boolean;
  channel: Channel | null;
  /** The next free posting times. */
  slots: Date[];
  onConnect: () => void;
  /** `remove` has the saved halves for platforms that were unticked. */
  save: (posts: Partial<Post>[], remove: string[], asDraft: boolean) => Promise<boolean>;
  remove: () => Promise<boolean>;
  discardFiles: (urls: string[]) => void;
  onClose: () => void;
}

export function PostForm({ start, wasScheduled, again, uploads, channel, slots, onConnect, save, remove, discardFiles, onClose }: Props) {
  const { data, confirm, change } = useStore();
  const [draft, setD] = useState(start);
  // Linked, copied and older files are measured here, so they can be checked too.
  const [facts, setFacts] = useState<Record<string, Partial<PostFile>>>({});
  const d: PostDraft = { ...draft, files: draft.files.map((f) => ({ ...facts[f.url], ...f })) };
  const unknown = d.files.filter((f) => !f.width && !facts[f.url]).map((f) => f.url).join(" ");
  useEffect(() => {
    for (const f of draft.files) if (unknown.split(" ").includes(f.url)) void measure(viewable(f.url), f.type).then((x) => setFacts((all) => ({ ...all, [f.url]: x })));
  }, [unknown]);
  const brand = data.accounts.find((a) => a.id === data.accountId);
  const hasInstagram = brand?.instagram !== false;
  const editing = Object.keys(start.ids).length > 0;
  const canYouTube = Boolean((channel && uploads) || start.ids.youtube) && !start.done.includes("youtube");
  // A new post goes to both unless someone says otherwise.
  const [want, setWant] = useState<Targets>(editing ? { instagram: Boolean(start.ids.instagram), youtube: Boolean(start.ids.youtube) } : again ? { instagram: again.to.instagram, youtube: again.to.youtube && canYouTube } : { instagram: hasInstagram || !canYouTube, youtube: canYouTube });
  const [ownTitle, setOwnTitle] = useState(Boolean(start.title) && start.title !== titleFrom(start.caption));
  const title = ownTitle ? (d.title ?? "") : titleFrom(d.caption);
  // Both platforms share the caption, unless YouTube has its own text.
  const description = d.description ?? d.caption;
  const [view, setView] = useState<"edit" | "preview">("edit"); // on small screens
  const story = want.instagram && d.kind === "story";
  // YouTube takes one video. Photos, carousels and stories go to Instagram only.
  const skipped = want.instagram && want.youtube && (story ? "Stories only go to Instagram." : d.files.length > 1 || d.files.some((f) => f.type !== "video") ? "YouTube takes one video, so this goes to Instagram only." : "");
  const to: Targets = { instagram: want.instagram, youtube: want.youtube && !skipped };
  const use: Use = story ? "story" : to.instagram ? "post" : "youtube";
  const maxFiles = story || !want.instagram ? 1 : MAX_FILES;
  const [dmMode, setDmMode] = useState<AutoDmMode>(start.automationId ? "saved" : "none");
  const [newDm, setNewDm] = useState<Automation | null>(null); // kept while switching, saved with the post
  const [dmWord, setDmWord] = useState("");
  const pickDm = (mode: AutoDmMode) => {
    setDmMode(mode);
    if (mode === "new" && !newDm) setNewDm(newAutoDm(d.caption));
    if (mode === "saved" && !data.automations.some((a) => a.id === d.automationId)) set({ automationId: data.automations.find((a) => a.scope === "media")?.id ?? null });
  };
  const autoDm = !to.instagram || story || dmMode === "none" ? undefined : dmMode === "new" ? newDm ? withWords(newDm, dmWord) : undefined : data.automations.find((a) => a.id === d.automationId);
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
  const dirty = Boolean(uploading) || want.instagram !== startWant.instagram || want.youtube !== startWant.youtube || JSON.stringify(draft) !== JSON.stringify(start) || dmMode !== (start.automationId ? "saved" : "none");

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const show = (list: string[]) => {
    setErrors(list);
    if (list.length) setView("edit");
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
    const list = asDraft ? [] : [...problems({ ...d, title }, to, description), ...(autoDm ? autoDmProblems(autoDm) : [])];
    show(list);
    if (list.length) return;
    if (asDraft && wasScheduled && !(await confirm({ title: "Turn this into a draft?", body: "It won't be posted until you schedule it again.", action: "Make it a draft" }))) return;
    setBusy(asDraft ? "draft" : "schedule");
    // A new auto-DM is saved first, so the post can point to it. Trying again saves the same one.
    if (autoDm && dmMode === "new" && !(await change({ action: "saveAutomation", automation: forSaving({ ...autoDm, name: titleFrom(d.caption).slice(0, 80) || "Scheduled post" }) }))) return setBusy("");
    const { ids, done: _, description: __, ...shared } = { ...d, automationId: autoDm?.id ?? null };
    const posts: Partial<Post>[] = [];
    if (to.instagram || !to.youtube) posts.push({ ...shared, platform: "instagram", id: ids.instagram });
    if (to.youtube) posts.push({ ...shared, title, caption: description, platform: "youtube", kind: "post", id: ids.youtube });
    const remove = Object.values(ids).filter((id) => !posts.some((p) => p.id === id));
    if (await save(posts, remove, asDraft)) {
      cleanUp(d.files);
      onClose();
    } else setBusy("");
  }

  const full = d.files.length >= maxFiles;

  return (
    <Workspace title={editing ? "Edit post" : again ? "Post again" : `Schedule a post${brand ? ` for ${brandLabel(brand)}` : ""}`} onClose={() => void close()}
        footer={
          <>
            {editing && <Button variant="tertiary" leadingIcon={RiDeleteBinLine} isDisabled={Boolean(busy)} onPress={async () => { if (await remove()) onClose(); }}>Delete</Button>}
            <Button variant="secondary" isDisabled={Boolean(uploading) || busy === "schedule"} isPending={busy === "draft"} onPress={() => submit(true)}>Save draft</Button>
            <Button isDisabled={Boolean(uploading) || busy === "draft"} isPending={busy === "schedule"} onPress={() => submit(false)}>Schedule</Button>
          </>
        }
      >
        <div ref={top} className="mx-auto grid max-w-6xl items-start gap-x-14 gap-y-6 px-4 py-6 sm:px-8 sm:py-9 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <Segmented label="Show" className="w-full lg:hidden" value={view} onChange={setView} options={[{ id: "edit", label: "Edit" }, { id: "preview", label: "Preview" }]} />
          <div className={cx("flex min-w-0 flex-col gap-8", view === "preview" && "max-lg:hidden")}>
            {errors.length > 0 && <Alert tone="danger" title="Please check this" announce="assertive"><ul className="list-disc ps-4">{errors.map((e) => <li key={e}>{e}</li>)}</ul></Alert>}
            {again?.noFiles && !d.files.length && <Alert tone="warning" title="Add the video or photo again">InstaDM deletes files a day after posting, and Instagram couldn't give this one back. The text and settings are still here.</Alert>}
            <section aria-label="Where to post" className="flex flex-col gap-2.5">
              <h3 className="text-sm font-medium text-fg">Post to</h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <PlatformBox id="instagram" name={data.account.ok ? "@" + data.account.username : "Not connected"} done={start.done.includes("instagram")} on={want.instagram} onChange={(instagram) => setWant({ ...want, instagram })} />
                <PlatformBox id="youtube" name={channel?.title ?? "Not connected"} done={start.done.includes("youtube")} on={to.youtube} isDisabled={!canYouTube || Boolean(skipped)} onChange={(youtube) => setWant({ ...want, youtube })} />
              </div>
              {skipped ? <p className="text-sm text-fg-2">{skipped}</p>
                : !start.done.includes("youtube") && (!channel ? <p className="flex flex-wrap items-center gap-2 text-sm text-fg-2">Connect your channel to post to both at once. <Button size="xs" variant="secondary" onPress={onConnect}>Connect YouTube</Button></p>
                  : !uploads && <p className="text-sm text-fg-2">YouTube needs file storage. {data.owner ? "Connect Backblaze B2 in Vercel, then you can post to both at once." : "Ask the owner of this InstaDM to connect it."}</p>)}
              {want.instagram && !data.account.ok && <Alert tone="warning" title="Instagram isn't connected">{hasInstagram ? "The Instagram post will fail unless you update the token in Brands before it's due." : "Connect it to this brand in Brands, or switch Instagram off."}</Alert>}
            </section>
            {want.instagram && <Segmented label="What to post" value={d.kind} onChange={(kind) => set({ kind })} options={[{ id: "post", label: "Post or reel" }, { id: "story", label: "Story" }]} />}

            <section aria-label="Photos and videos" className="flex flex-col gap-3">
              {d.files.length > 0 && (
                <ul className="flex flex-wrap gap-3">
                  {d.files.map((f, i) => (
                    <li key={f.url + i} className="flex w-24 flex-col gap-1">
                      <Thumb file={f} className="aspect-4/5 w-full rounded-md" />
                      <span className="min-h-4 text-xs text-fg-2 tabular-nums">{[f.seconds && duration(Math.round(f.seconds)), f.size && fileSize(f.size)].filter(Boolean).join(", ")}</span>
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
              {to.instagram && d.files.length > 1 && <p className="text-sm text-fg-2">Instagram crops every photo to the shape of the first one.</p>}
              {to.instagram && d.files.some((f) => f.type === "video" && (f.width ?? 0) > 1920) && <Alert tone="warning" title="This video may be too big for Instagram">Instagram takes videos up to 1920 pixels wide. Yours is {Math.max(...d.files.map((f) => f.width ?? 0))}. Export it in 1080p to be safe.</Alert>}
              {uploading ? (
                <div className="rounded-lg border bg-surface p-4"><ProgressBar label={uploading.percent === undefined ? uploading.name : `Uploading ${uploading.name}`} value={uploading.percent} hint={uploading.percent === undefined ? "Large videos can take a few minutes. Keep this page open." : undefined} /></div>
              ) : uploads && !full && (
                <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}
                  className={cx("flex items-center gap-3 rounded-lg border border-dashed transition-colors", d.files.length ? "justify-between px-4 py-3" : "flex-col px-6 py-9 text-center", over ? "border-accent bg-accent-soft" : "border-line-strong")}>
                  {!d.files.length && <RiUploadCloud2Line aria-hidden className="size-6 text-fg-2" />}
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

            {to.instagram
              ? !story && <Textarea label={to.youtube && d.description === undefined ? "Instagram caption and YouTube description" : "Instagram caption"} rows={5} maxLength={2200} showCount hint={hashtags(d.caption) ? `${hashtags(d.caption)} of 30 hashtags` : undefined} placeholder="Write a caption, with #hashtags and @mentions" value={d.caption} onChange={(caption) => set({ caption })} />
              : <Textarea label="YouTube description" rows={5} maxLength={5000} showCount placeholder="Say what the video is about" value={description} onChange={(text) => set(d.description === undefined ? { caption: text } : { description: text })} />}
            {to.youtube && (
              <section aria-label="YouTube details" className="flex flex-col gap-4">
                <Input label="YouTube title" maxLength={100} hint={ownTitle ? `${title.length}/100` : "Taken from the first line of your caption. Change it if you like."} value={title} onChange={(title) => { setOwnTitle(true); set({ title }); }} />
                {to.instagram && <Checkbox isSelected={d.description !== undefined} onChange={(own) => set({ description: own ? d.caption : undefined })}>Write a different description for YouTube</Checkbox>}
                {to.instagram && d.description !== undefined && <Textarea label="YouTube description" rows={5} maxLength={5000} showCount value={d.description} onChange={(text) => set({ description: text })} />}
                {/\b(comment|dm)\b/i.test(description) && <p className="text-sm text-fg-2">Auto-DMs only work on Instagram. If your text asks people to comment for a link, write a different one for YouTube.</p>}
              </section>
            )}

            {to.instagram && !story && <PostAutoDm mode={dmMode} onMode={pickDm} dm={newDm} setDm={setNewDm} word={dmWord} setWord={setDmWord} savedId={d.automationId} onSaved={(automationId) => set({ automationId })} caption={d.caption} onCaption={(caption) => set({ caption })} />}

            <section aria-label="When" className="flex flex-col gap-3">
              <DateTimePicker label={`Post at (${zoneName})`} value={d.at ? fromDate(new Date(d.at), ZONE) : null} minValue={nowIn(ZONE)} onChange={(v) => set({ at: v ? v.toDate().toISOString() : null })} />
              <div className="flex flex-wrap gap-2">{slots.map((t) => <Button key={t.getTime()} size="xs" variant="secondary" onPress={() => set({ at: t.toISOString() })}>{t.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, {timeOf(t.toISOString())}</Button>)}</div>
            </section>

            <section aria-label="Labels" className="flex flex-col gap-3">
              <Checkbox isSelected={Boolean(d.aiContent)} onChange={(aiContent) => set({ aiContent })}>It has realistic AI-made or altered people, voices or events</Checkbox>
              {d.aiContent && <p className="-mt-1 text-sm text-fg-2">{to.instagram && to.youtube ? "Instagram and YouTube are both told, and add their AI label." : `${to.youtube ? "YouTube" : "Instagram"} is told, and adds its AI label.`}</p>}
              {to.youtube && <Checkbox isSelected={Boolean(d.madeForKids)} onChange={(madeForKids) => set({ madeForKids })}>This video is made for kids (YouTube)</Checkbox>}
            </section>
            {to.instagram && !story && isVideo && <Checkbox isSelected={d.shareToFeed} onChange={(shareToFeed) => set({ shareToFeed })}>Also show the reel in my feed</Checkbox>}
          </div>
          <Preview d={{ ...d, title }} to={to} description={description} channel={channel} zone={zoneName} autoDm={autoDm} className={cx(view === "edit" && "max-lg:hidden")} />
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
