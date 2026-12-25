// Scheduled posts: what a post is, and how it gets published.
//
// A post moves through: draft → scheduled → publishing → published (or failed).
//
//  - Vercel wakes tick() every 15 minutes, up to 15 minutes late. It looks
//    ahead, gets Instagram to prepare what's due soon, and queues a message for
//    the exact minute.
//  - processPost() publishes one post if it's due. It is safe to call at any
//    time and more than once: a lock allows one worker per post, and after an
//    unclear answer it asks Instagram whether the post already went out.
import crypto from "node:crypto";
import { send } from "@vercel/queue";
import { getAccounts } from "./accounts.js";
import { containerStatus, createContainer, findPosted, getMediaFiles, getPermalink, publishContainer } from "./instagram.js";
import { copyFromInstagram, isDriveLink } from "./drive.js";
import { isUpload, listFiles, openLink, removeFiles, saveCover, uploadFolder, uploadsReady, withoutCover } from "./files.js";
import * as store from "./store.js";
import { getChannel, uploadVideo } from "./youtube.js";

// YouTube works differently: the video is uploaded half an hour early as private,
// and YouTube itself makes it public at the chosen minute.
//
// One video for both platforms is two posts with the same `group`. Each goes out
// (or fails) on its own; the dashboard shows and edits them as one.

export const TOPIC = "publish-post";
const MINUTE = 60_000;
const LOOK_AHEAD = 35 * MINUTE; // longer than the longest gap between two ticks
const CONTAINER_LIFE = 20 * 60 * MINUTE; // Instagram drops them after 24 hours
const MAX_PREPARING = 30 * MINUTE;
const MAX_TRIES = 4;
const LOCK_SECONDS = 330; // longer than a function may run (300)
const YOUTUBE_EARLY = 30 * MINUTE; // time for YouTube to process the video
const TOO_LATE = 24 * 60 * MINUTE; // e.g. the account was removed and came back weeks later
const KEEP_PUBLISHED = 60 * 24 * 60 * MINUTE;
const KEEP_FILES = 24 * 60 * MINUTE; // photos and videos stay this long after they're posted

const isYouTube = (p) => p.platform === "youtube";
const filesDone = (p, now) => p.status === "published" && Date.parse(p.publishedAt) <= now - KEEP_FILES;
// When work on a post begins.
const startsAt = (p) => Date.parse(p.at) - (isYouTube(p) ? YOUTUBE_EARLY : 0);


// ---------- checking what the dashboard sends ----------
const publicUrl = (s) => {
  try {
    const u = new URL(String(s ?? "").trim());
    return u.protocol === "https:" && u.hostname.includes(".") ? u.href : null;
  } catch {
    return null;
  }
};

// What's known about a file: bytes, length and size in pixels. Used to refuse a file now
// that Instagram would refuse at posting time.
const facts = (f) => Object.fromEntries(["size", "seconds", "width", "height"].filter((k) => Number.isFinite(f?.[k]) && f[k] > 0).map((k) => [k, Math.round(f[k] * 10) / 10]).concat(f?.cover === true ? [["cover", true]] : []));
const MB = 1024 * 1024;
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
function fileProblem(f, kind) {
  if (f.type === "image") {
    if (f.size > 8 * MB) return "Instagram photos can be up to 8 MB";
    const ratio = f.width / f.height; // NaN when unknown
    return kind === "post" && (ratio < 0.795 || ratio > 1.915) ? "That photo is too tall or too wide for an Instagram post. Upload it again here and white borders are added." : null;
  }
  const [mb, longest, name] = kind === "story" ? [100, 60, "story videos"] : [300, 900, "videos"];
  if (f.size > mb * MB) return `Instagram ${name} can be up to ${mb} MB. This one is ${Math.round(f.size / MB)} MB.`;
  if (f.seconds < 3) return "Instagram videos must be at least 3 seconds long";
  return f.seconds > longest + 1 ? `Instagram ${name} can be up to ${longest / 60 === 1 ? "60 seconds" : "15 minutes"}. This one is ${minutes(f.seconds)}.` : null;
}

export function checkPost(input, now = Date.now()) {
  const youtube = isYouTube(input);
  const kind = !youtube && input.kind === "story" ? "story" : "post";
  const files = (Array.isArray(input.files) ? input.files : []).map((f) => ({ url: publicUrl(f?.url), type: f?.type === "video" ? "video" : "image", ...facts(f) }));
  const caption = kind === "story" ? "" : String(input.caption ?? "").trim();
  const title = youtube ? String(input.title ?? "").trim() : "";
  const draft = Boolean(input.draft);
  const at = new Date(input.at ?? NaN);
  const fail = (error) => ({ error });
  if (files.some((f) => !f.url)) return fail("Every photo or video needs a public link starting with https://");
  if (files.some((f) => isDriveLink(f.url))) return fail("Instagram can't open Google Drive links directly. Remove the file and add the link again, so it's copied first.");
  if (youtube) {
    if (files.length > 1 || files.some((f) => f.type !== "video")) return fail("YouTube takes one video");
    if (title.length > 100) return fail("The YouTube title can be up to 100 characters");
    if (/[<>]/.test(title + caption)) return fail("YouTube doesn't allow < or > in the title or description");
    if (caption.length > 5000) return fail("The YouTube description can be up to 5,000 characters");
    if (!draft && !title) return fail("Add a title for YouTube");
  }
  if (files.length > 20) return fail("A post can have up to 20 photos and videos");
  if (kind === "story" && files.length > 1) return fail("A story can have one photo or video");
  if (!youtube && caption.length > 2200) return fail("The caption can be up to 2,200 characters");
  if (!youtube && (caption.match(/#[\p{L}\p{M}\p{N}_]+/gu) ?? []).length > 30) return fail("Instagram allows up to 30 hashtags");
  if (!youtube && (caption.match(/(^|\s)@[\w.]+/g) ?? []).length > 20) return fail("Instagram allows up to 20 @mentions");
  if (!draft) {
    if (!files.length) return fail("Add a photo or video");
    const wrong = !youtube && files.map((f) => fileProblem(f, kind)).find(Boolean);
    if (wrong) return fail(wrong);
    if (Number.isNaN(at.getTime())) return fail("Choose a date and time");
    if (at.getTime() < now - 2 * MINUTE) return fail("That time has already passed");
    if (at.getTime() > now + 366 * 24 * 60 * MINUTE) return fail("Choose a time within the next year");
  }
  return {
    post: {
      platform: youtube ? "youtube" : "instagram",
      group: input.group ? String(input.group).slice(0, 80) : null,
      kind, files, caption,
      ...(youtube ? { title, madeForKids: Boolean(input.madeForKids) } : {}),
      aiContent: Boolean(input.aiContent), // both platforms show a label
      at: Number.isNaN(at.getTime()) ? null : at.toISOString(),
      shareToFeed: input.shareToFeed !== false,
      automationId: !youtube && input.automationId ? String(input.automationId).slice(0, 80) : null,
      status: draft ? "draft" : "scheduled",
    },
  };
}

// ---------- changes made in the dashboard ----------
const BUSY = { error: "This post is being published right now. Refresh in a minute.", status: 409 };
const fresh = { tries: 0, error: null, container: null, children: null, preparedAt: null, session: null, size: null };

// What's still missing before a YouTube post can go out.
async function youtubeProblem(acctId, post) {
  if (!isYouTube(post) || post.status === "draft") return null;
  // Our server reads this file, so it only opens files in the account's own folder.
  if (!post.files.every((f) => isUpload(f.url, acctId))) return "For YouTube, upload the video or use a Google Drive link";
  return (await getChannel(acctId)) ? null : "Connect a YouTube channel in Brands first";
}

// Saves the same video for Instagram and YouTube: both, or neither if one isn't right.
// `remove` lists the group's posts for a platform that is no longer chosen.
const instagramProblem = (acct, post) => (acct.ig === null && !isYouTube(post) && post.status === "scheduled" ? "Connect Instagram to this brand first, or post to YouTube only" : null);

export async function savePosts(acct, inputs, remove = []) {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 2) return { error: "Nothing to save", status: 400 };
  if (inputs.length === 2 && isYouTube(inputs[0]) === isYouTube(inputs[1])) return { error: "Choose Instagram and YouTube once each", status: 400 };
  for (const input of inputs) {
    const c = checkPost(input);
    const error = c.error ?? instagramProblem(acct, c.post) ?? (await youtubeProblem(acct.id, c.post));
    if (error) return { error, status: 400 };
    const old = input.id && (await store.getPost(acct.id, String(input.id)));
    if (old?.status === "publishing") return BUSY;
  }
  // A copy of an old post, saved just after that post's files were deleted.
  const all = inputs.some((i) => !i.id && i.files?.length) ? await store.getPosts(acct.id) : [];
  const has = (posts, url) => posts.some((p) => p.files.some((f) => f.url === url));
  const lost = inputs.some((i) => !i.id && (i.files ?? []).some((f) => has(all.filter((p) => p.filesGone), f.url) && isUpload(f.url, acct.id) && !has(all.filter((p) => !p.filesGone), f.url)));
  if (lost) return { error: "That file was deleted a day after posting. Add it again.", status: 409 };
  const group = inputs.find((i) => i.group)?.group ?? (inputs.length > 1 ? crypto.randomUUID() : null);
  for (const input of inputs) {
    const r = await savePost(acct, { ...input, group });
    if (r.error) return r;
  }
  return forEach(remove, (id) => deletePost(acct, id));
}

/** Keeps a small picture of a stored file, and what's known about the file, on every post that uses it. */
export async function addCover(acct, url, image, known) {
  if (!uploadsReady() || !isUpload(url, acct.id)) return false;
  const bytes = Buffer.from(String(image ?? "").slice(0, 400_000), "base64"), cover = bytes.length > 100 && bytes.length < 250_000 && bytes.readUIntBE(0, 3) === 0xffd8ff;
  if (cover) await saveCover(url, bytes);
  const more = facts({ ...known, cover });
  for (const { id } of (await store.getPosts(acct.id)).filter((p) => p.files.some((f) => f.url === url))) {
    // Skipped while it's being posted: that saves the post too.
    await store.withLock(`post:${acct.id}:${id}`, 10, async () => {
      const post = await store.getPost(acct.id, id);
      if (post && !post.filesGone) await store.putPost(acct.id, { ...post, files: post.files.map((f) => (f.url === url ? { ...more, ...f, ...(cover && { cover }) } : f)) });
    });
  }
  return cover;
}

/** The files of a post that went out, so it can go out again: ours, or a copy from Instagram. Empty if neither has them. */
export async function filesAgain(acct, ids) {
  const old = (await Promise.all(ids.slice(0, 2).map((id) => store.getPost(acct.id, String(id))))).filter(Boolean);
  const kept = old.find((p) => p.files.length && (!p.filesGone || !p.files.some((f) => isUpload(f.url, acct.id))));
  if (kept) return kept.files;
  const ig = old.find((p) => p.mediaId);
  if (!ig || !uploadsReady()) return [];
  const copied = [];
  try {
    for (const f of await getMediaFiles(acct, ig.mediaId)) copied.push(await copyFromInstagram(f.url, uploadFolder(acct.id)));
    return copied;
  } catch (e) {
    console.error("Getting files back from Instagram:", e.message);
    await deleteFiles(acct.id, copied);
    return [];
  }
}

/** Two posts trade times: both change, or neither. Each is one or two ids (its platforms). */
export async function swapTimes(acct, first, second) {
  const sides = await Promise.all([first, second].map((ids) => Promise.all(ids.slice(0, 2).map((id) => store.getPost(acct.id, String(id))))));
  const all = sides.flat();
  if (sides.some((s) => !s.length) || all.includes(null)) return { error: "One of those posts was deleted. Refresh and try again.", status: 404 };
  if (new Set(all.map((p) => p.id)).size !== all.length) return { error: "Choose two different posts", status: 400 };
  if (all.some((p) => p.status !== "scheduled" || startsAt(p) <= Date.now())) return { error: "One of those posts is already going out", status: 409 };
  const [a, b] = sides.map((s) => s[0].at);
  if (a === b) return { error: "Both posts are set for the same time. Change one of them first.", status: 409 };
  const moves = [...sides[0].map((p) => [p, b]), ...sides[1].map((p) => [p, a])], done = [];
  for (const [post, at] of moves) {
    const r = await savePost(acct, { ...post, at });
    if (r.error) {
      for (const old of done) await savePost(acct, old);
      return r;
    }
    done.push(post);
  }
  return {};
}

/** Does the same to each post. Carries on after a problem, then reports the first one. */
export async function forEach(ids, change) {
  let problem = null;
  for (const id of ids) {
    const r = await change(String(id));
    if (r.error) problem ??= r;
  }
  return problem ?? {};
}

export async function savePost(acct, input) {
  const checked = checkPost(input);
  const problem = checked.error ?? (await youtubeProblem(acct.id, checked.post));
  if (problem) return { error: problem, status: 400 };
  const id = input.id ? String(input.id) : crypto.randomUUID();
  const r = await store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, async () => {
    const old = input.id ? await store.getPost(acct.id, id) : null;
    if (input.id && !old) return { error: "That post was deleted", status: 404 };
    if (old?.status === "publishing") return BUSY;
    if (old?.status === "published") return { error: "That was already posted", status: 409 };
    const now = new Date().toISOString();
    const post = await store.putPost(acct.id, { id, createdAt: old?.createdAt ?? now, updatedAt: now, ...checked.post, ...fresh });
    await deleteFiles(acct.id, (old?.files ?? []).filter((f) => !post.files.some((x) => x.url === f.url)));
    return { post };
  });
  if (r?.post?.status === "scheduled" && startsAt(r.post) - Date.now() < LOOK_AHEAD) await queuePost(acct.id, r.post);
  return r ?? BUSY;
}

export async function publishNow(acct, id) {
  const r = await store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, async () => {
    const post = await store.getPost(acct.id, id);
    if (!post) return { error: "That post was deleted", status: 404 };
    if (post.status === "publishing") return BUSY;
    if (post.status === "published") return { error: "That was already posted", status: 409 };
    const checked = checkPost({ ...post, draft: false, at: new Date().toISOString() });
    const problem = checked.error ?? (await youtubeProblem(acct.id, checked.post));
    if (problem) return { error: problem, status: 400 };
    return { post: await store.putPost(acct.id, { ...post, ...checked.post, ...fresh, updatedAt: new Date().toISOString() }) };
  });
  if (r?.post) await queuePost(acct.id, r.post);
  return r ?? BUSY;
}

export async function deletePost(acct, id) {
  const r = await store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, async () => {
    const post = await store.getPost(acct.id, id);
    if (post?.status === "publishing") return BUSY;
    await store.removePost(acct.id, id);
    await deleteFiles(acct.id, post?.files ?? []);
    return {};
  });
  return r ?? BUSY;
}

// Deletes uploads that belong to this account and that no other post needs. False if storage refused.
export async function deleteFiles(acctId, files, now = Date.now()) {
  if (!uploadsReady() || !files.length) return true;
  const used = new Set((await store.getPosts(acctId)).filter((p) => !filesDone(p, now)).flatMap((p) => p.files.map((f) => f.url)));
  const mine = files.map((f) => f.url).filter((u) => isUpload(u, acctId) && !used.has(u));
  try {
    if (mine.length) await removeFiles(mine);
    return true;
  } catch (e) {
    console.error("Couldn't delete uploads:", e.message);
    return false;
  }
}

// A day after posting, its files go. `filesGone` keeps this from being done twice.
const clearFiles = (acct, id, now) =>
  store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, async () => {
    const post = await store.getPost(acct.id, id);
    if (post && filesDone(post, now) && (await deleteFiles(acct.id, post.files, now))) await store.putPost(acct.id, { ...post, filesGone: true });
  });

// ---------- timing ----------
async function queuePost(acctId, post, delay = Math.max(0, startsAt(post) - Date.now())) {
  const message = { acctId, id: post.id };
  if (!process.env.VERCEL) {
    setTimeout(() => processPost(message).catch((e) => console.error(e)), delay).unref?.(); // local preview
    return;
  }
  try {
    await send(TOPIC, message, { delaySeconds: Math.ceil(delay / 1000) });
  } catch (e) {
    console.error("Queue unavailable, the next 15-minute check will publish this:", e.message);
  }
}

export async function tick(now = Date.now()) {
  await store.setShared("scheduleTick", new Date(now).toISOString());
  for (const acct of await getAccounts()) {
    try {
      for (const post of await store.getPosts(acct.id)) {
        if (post.status === "published" && Date.parse(post.publishedAt) < now - KEEP_PUBLISHED) await store.removePost(acct.id, post.id);
        else if (filesDone(post, now) && post.files.length && !post.filesGone && uploadsReady()) await clearFiles(acct, post.id, now);
        if (!["scheduled", "publishing"].includes(post.status)) continue;
        const wait = startsAt(post) - now;
        if (wait > LOOK_AHEAD) continue;
        // Overdue posts go through the queue too, so one slow post can't hold up the rest.
        if (wait > MINUTE && !isYouTube(post)) await prepareEarly(acct, post.id);
        await queuePost(acct.id, post, Math.max(0, wait));
      }
    } catch (e) {
      console.error(`Scheduled posts for ${acct.id}:`, e.message); // the other accounts still run
    }
  }
  if (await store.claimOnce("cleanup:" + store.dayOf(now))) await removeAbandonedUploads(now).catch((e) => console.error(e.message));
}
export const lastTick = () => store.getShared("scheduleTick");

// Files uploaded in a form that was never saved.
async function removeAbandonedUploads(now) {
  if (!uploadsReady()) return;
  const used = new Set();
  for (const acct of await getAccounts()) for (const p of await store.getPosts(acct.id)) if (!filesDone(p, now)) p.files.forEach((f) => used.add(f.url));
  const files = await listFiles("posts/");
  // Only accounts that are still here: a removed account may come back.
  const accounts = await getAccounts();
  const old = files.filter((b) => b.uploadedAt < now - 24 * 60 * MINUTE && !used.has(withoutCover(b.url)) && accounts.some((a) => isUpload(b.url, a.id)));
  if (old.length) await removeFiles(old.map((b) => b.url));
}

// ---------- publishing ----------
// Instagram downloads the files while there's still time, so the post goes out on the minute.
const prepareEarly = (acct, id) =>
  store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, async () => {
    const post = await store.getPost(acct.id, id);
    if (post?.status !== "scheduled") return;
    await prepare(acct, post).catch((e) => console.error("Preparing early failed, trying again when it's due:", e.message));
  });

export async function processPost({ acctId, id }) {
  const acct = (await getAccounts()).find((a) => a.id === acctId);
  if (!acct) return "no account";
  const result = await store.withLock(`post:${acct.id}:${id}`, LOCK_SECONDS, () => publishIfDue(acct, id));
  if (!result) {
    await queuePost(acctId, { id }, 20_000); // being saved or prepared this second
    return "busy";
  }
  if (result.again) await queuePost(acctId, result.post, result.again);
  return result.state;
}

async function publishIfDue(acct, id) {
  let post = await store.getPost(acct.id, id);
  if (!post || !["scheduled", "publishing"].includes(post.status)) return { state: "nothing to do" };
  if (startsAt(post) > Date.now() + 5000) return { state: "not due" }; // moved to later: a newer message is queued
  try {
    if (post.status === "scheduled" && Date.now() - Date.parse(post.at) > TOO_LATE) throw new Error("This post was missed by more than a day, so it wasn't sent. Choose a new time or try again.");
    if (isYouTube(post)) return await publishToYouTube(acct, post);
    // A previous try ended without a clear answer. Ask before publishing again.
    if (post.status === "publishing" && post.container) {
      const s = await containerStatus(acct, post.container);
      if (!s.ok) throw new PublishError(s);
      if (s.data.status_code === "PUBLISHED") return await finished(acct, post, null);
    }
    const ready = await prepare(acct, post, 40_000);
    post = ready.post;
    if (!ready.done) {
      if (Date.now() - Date.parse(post.preparedAt) > MAX_PREPARING) throw new Error("Instagram didn't finish processing the file. Try a different file.");
      return { state: "preparing", again: 30_000, post };
    }
    post = await store.putPost(acct.id, { ...post, status: "publishing" }); // written first, so a crash is noticed
    const r = await publishContainer(acct, post.container);
    if (!r.ok) {
      const e = new PublishError(r);
      e.refused = !e.temporary; // a clear no: it's certainly not on Instagram
      throw e;
    }
    return await finished(acct, post, r.data.id);
  } catch (e) {
    return failed(acct, post, e);
  }
}

async function publishToYouTube(acct, post) {
  if (post.status !== "publishing") post = await store.putPost(acct.id, { ...post, status: "publishing" });
  const video = await uploadVideo(acct.id, post, async (patch) => (post = await store.putPost(acct.id, { ...post, ...patch })), 140_000);
  if (!video) return { state: "uploading", again: 1000, post };
  if (!video.id) throw new Error("YouTube didn't return the video");
  const publishedAt = new Date(Math.max(Date.now(), Date.parse(post.at))).toISOString();
  await store.putPost(acct.id, { ...post, status: "published", publishedAt, permalink: "https://youtu.be/" + video.id, error: null, session: null });
  await store.logActivity(acct.id, { type: "youtube", ok: true, automation: post.title });
  return { state: "published" };
}

class PublishError extends Error {
  constructor(r) {
    const e = r.data?.error ?? {};
    const noPermission = e.code === 10 || (e.code >= 200 && e.code < 300) || /permission/i.test(r.error ?? "");
    super(noPermission ? "This account's token isn't allowed to post. Make a new token with the content publishing permission, then update it in Brands." : e.error_user_msg || r.error || `Instagram answered with error ${r.status}`);
    // Busy, rate-limited or "not ready yet": worth trying again. The rest won't fix itself.
    this.temporary = !noPermission && (r.status >= 500 || r.status === 429 || Boolean(e.is_transient) || [1, 2, 4, 17, 9007].includes(e.code));
  }
}

const isVideo = (f) => f.type === "video";
// Instagram may take a while to fetch the file, so its link lasts six hours.
const fileField = async (acct, f) => ({ [isVideo(f) ? "video_url" : "image_url"]: await openLink(f.url, acct.id, { hours: 6 }) });

async function newContainer(acct, fields) {
  const r = await createContainer(acct, fields);
  if (!r.ok) throw new PublishError(r);
  return r.data.id;
}

// Creates the container(s) and waits up to `patience` ms for them to be ready.
// Progress is saved at each step, so a later call carries on from there.
async function prepare(acct, post, patience = 0) {
  const until = Date.now() + patience;
  const save = async (patch) => (post = await store.putPost(acct.id, { ...post, ...patch }));
  if (post.preparedAt && Date.now() - Date.parse(post.preparedAt) > CONTAINER_LIFE) await save({ container: null, children: null, preparedAt: null });

  const settled = async (ids) => {
    for (;;) {
      const all = await Promise.all(ids.map((id) => containerStatus(acct, id)));
      for (const s of all) {
        if (!s.ok) throw new PublishError(s);
        if (s.data.status_code === "EXPIRED") {
          await save({ container: null, children: null, preparedAt: null });
          return false;
        }
        if (s.data.status_code === "ERROR") throw new Error(`Instagram couldn't use the file. ${s.data.status ?? ""}`.trim());
      }
      if (all.every((s) => ["FINISHED", "PUBLISHED"].includes(s.data.status_code))) return true;
      if (Date.now() + 4000 > until) return false;
      await new Promise((r) => setTimeout(r, 4000));
    }
  };

  if (!post.container) {
    const [first] = post.files;
    const label = post.aiContent ? { is_ai_generated: true } : {};
    const preparedAt = post.preparedAt ?? new Date().toISOString();
    if (post.files.length > 1) {
      if (!post.children) {
        const children = await Promise.all(post.files.map(async (f) => newContainer(acct, { ...(await fileField(acct, f)), ...(isVideo(f) ? { media_type: "VIDEO" } : {}), is_carousel_item: true })));
        await save({ children, preparedAt });
      }
      if (!(await settled(post.children))) return { done: false, post };
      await save({ container: await newContainer(acct, { media_type: "CAROUSEL", children: post.children.join(","), caption: post.caption, ...label }) });
    } else if (post.kind === "story") {
      await save({ container: await newContainer(acct, { ...(await fileField(acct, first)), media_type: "STORIES", ...label }), preparedAt });
    } else if (isVideo(first)) {
      await save({ container: await newContainer(acct, { ...(await fileField(acct, first)), media_type: "REELS", caption: post.caption, share_to_feed: post.shareToFeed, ...label }), preparedAt });
    } else {
      await save({ container: await newContainer(acct, { ...(await fileField(acct, first)), caption: post.caption, ...label }), preparedAt });
    }
  }
  return { done: await settled([post.container]), post };
}

async function finished(acct, post, mediaId) {
  const now = new Date().toISOString();
  // Saved before anything else: from here on it can't be posted twice.
  post = await store.putPost(acct.id, { ...post, status: "published", publishedAt: now, mediaId, error: null });
  const label = post.caption.slice(0, 60) || (post.kind === "story" ? "Story" : "Post");
  await store.logActivity(acct.id, { type: "published", ok: true, automation: label });
  try {
    // After an unclear answer we know it's up, but not its id: find it, for its link and auto-DM.
    if (!mediaId && post.kind !== "story") {
      mediaId = await findPosted(acct, post.caption, Date.parse(post.preparedAt));
      if (mediaId) post = await store.putPost(acct.id, { ...post, mediaId });
    }
    if (mediaId && post.automationId) {
      const auto = (await store.getAutomations(acct.id)).find((a) => a.id === post.automationId);
      if (auto?.scope === "media" && !auto.mediaIds.includes(mediaId)) await store.upsertAutomation(acct.id, { ...auto, enabled: true, mediaIds: [...auto.mediaIds, mediaId] });
    }
    const permalink = mediaId ? await getPermalink(acct, mediaId) : null;
    if (permalink) await store.putPost(acct.id, { ...post, permalink });
  } catch (e) {
    console.error("Posted, but tidying up failed:", e.message);
  }
  return { state: "published" };
}

async function failed(acct, post, e) {
  // Only an answer from Instagram that says so is final. A dropped connection isn't.
  const temporary = e.temporary ?? (e.name === "TypeError" || e.name === "TimeoutError");
  const tries = (post.tries ?? 0) + 1;
  console.error(`Post ${post.id}, try ${tries}:`, e.message);
  if (temporary && tries < MAX_TRIES) {
    const again = await store.putPost(acct.id, { ...((await store.getPost(acct.id, post.id)) ?? post), tries, error: e.message });
    return { state: "will retry", again: tries * 2 * MINUTE, post: again };
  }
  const unsure = !isYouTube(post) && post.status === "publishing" && !e.refused;
  const error = unsure ? `Instagram didn't confirm this post (${e.message}). Check your profile before trying again, so it isn't posted twice.` : e.message;
  await store.putPost(acct.id, { ...post, status: "failed", tries, error, container: null, children: null, preparedAt: null, session: null });
  await store.logActivity(acct.id, { type: isYouTube(post) ? "youtube" : "published", ok: false, error, automation: post.title || post.caption.slice(0, 60) || "Post" });
  return { state: "failed" };
}
