// Claude's scheduling tools. They save through the same rules as the dashboard
// (lib/posts.js), and one post for both platforms is one post here too.
import crypto from "node:crypto";
import * as store from "./store.js";
import { B, IDS, READ, S, ToolError, WRITE, account, schema } from "./claude-common.js";
import { copyFromDrive, isDriveLink } from "./drive.js";
import { deleteFiles, deletePost, filesAgain, forEach, publishNow, savePosts } from "./posts.js";
import { isUpload, SETUP, sizeOf, uploadFolder, uploadsReady } from "./files.js";
import { getChannel } from "./youtube.js";

const MINUTE = 60_000;
const platformOf = (p) => p.platform ?? "instagram";
const isOpen = (p) => ["draft", "scheduled", "failed"].includes(p.status);
const ok = (r) => {
  if (r.error) throw new ToolError(r.error);
  return r;
};

// ---------- times ----------
const ZONE = store.ZONE;
/** How far ZONE is ahead of UTC at a moment, in minutes. */
function ahead(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / MINUTE) * MINUTE) / MINUTE);
}
/** 2030-01-05T19:30:00+05:30, so Claude never has to convert. */
function local(at) {
  const ms = new Date(at).getTime(), off = ahead(ms), two = (n) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  return new Date(ms + off * MINUTE).toISOString().slice(0, 19) + (off < 0 ? "-" : "+") + two(off / 60) + ":" + two(off % 60);
}
function freeTimes(times, posts, count = 6) {
  const planned = posts.filter((p) => p.status === "scheduled").map((p) => Date.parse(p.at)), out = [];
  for (let d = 0; d < 60 && out.length < count; d++) {
    const day = store.dayOf(Date.now() + d * 24 * 60 * MINUTE);
    for (const t of times) {
      const utc = Date.parse(`${day}T${t}:00Z`), at = utc - ahead(utc) * MINUTE;
      if (out.length < count && at > Date.now() + 5 * MINUTE && !planned.some((x) => Math.abs(x - at) < 15 * MINUTE)) out.push(local(at));
    }
  }
  return out;
}
function readTime(at) {
  if (!/(Z|[+-]\d\d:?\d\d)$/i.test(at) || Number.isNaN(Date.parse(at))) throw new ToolError(`"at" needs a date, time and UTC offset, like ${local(Date.now() + 24 * 60 * MINUTE)}`);
  return new Date(at).toISOString();
}

// ---------- posts ----------
function bundles(posts) {
  const map = new Map();
  for (const p of posts) map.set(p.group || p.id, [...(map.get(p.group || p.id) ?? []), p]);
  return map;
}
async function findPost(acct, id) {
  const found = bundles(await store.getPosts(acct.id)).get(id);
  if (!found) throw new ToolError(`No post with id "${id}" on this brand. Use list_posts.`);
  return found;
}
const nameOf = (b) => (b.find((p) => p.title)?.title || b.find((p) => p.caption)?.caption || "a post").split("\n")[0].slice(0, 80);
const timeOf = (b) => b.map((p) => p.publishedAt ?? p.at).find(Boolean) ?? null;

function present(id, b) {
  const ig = b.find((p) => platformOf(p) === "instagram"), yt = b.find((p) => platformOf(p) === "youtube"), any = ig ?? yt;
  const at = timeOf(b);
  return {
    id,
    platforms: Object.fromEntries(b.map((p) => [platformOf(p), { status: p.status, ...(p.error ? { problem: p.error } : {}), ...(p.permalink ? { link: p.permalink } : {}) }])),
    at: at && local(at),
    caption: any.caption,
    ...(yt ? { youtube_title: yt.title } : {}),
    ...(ig && yt && ig.caption !== yt.caption ? { youtube_description: yt.caption } : {}),
    ...(b.some((p) => p.aiContent) ? { ai_content: true } : {}),
    ...(any.kind === "story" ? { story: true } : {}),
    files: any.files.map((f) => f.type),
    ...(ig?.automationId ? { auto_dm_id: ig.automationId } : {}),
  };
}
const saved = async (acct, id) => present(id, await findPost(acct, id));

/** 100 characters at most, never cutting a word or an emoji in half. */
const fit = (s) => (s.length <= 100 ? s : s.slice(0, 101).replace(/\s+\S*$/, "").slice(0, 100).replace(/[\uD800-\uDBFF]$/, "").trim());
const titleFrom = (caption) => fit((caption.split("\n").find((l) => l.trim()) ?? "").replace(/[<>]/g, "").replace(/(\s*#[\p{L}\p{M}\p{N}_]+)+\s*$/u, "").trim());

/** Turns links into files. Drive files are copied into the brand's own storage. */
async function getFiles(acct, links, use, copied) {
  const files = [];
  if (links.length > 20) throw new ToolError("A post can have up to 20 photos and videos");
  for (const url of links) {
    if (isDriveLink(url)) {
      if (!uploadsReady()) throw new ToolError("Google Drive links need file storage. " + SETUP);
      const file = await copyFromDrive(url, uploadFolder(acct.id), use).catch((e) => {
        if (!e.status) console.error("Drive import:", e);
        throw new ToolError(e.name === "TimeoutError" ? "Copying from Google Drive took too long. Try a smaller file." : e.status ? e.message : "The file couldn't be copied from Google Drive");
      });
      copied.push(file);
      files.push(file);
    } else {
      const ext = URL.canParse(url) ? new URL(url).pathname.match(/\.(jpe?g|mp4|mov)$/i)?.[1].toLowerCase() : null;
      if (!ext) throw new ToolError(`Use upload_file for a file on this computer, a Google Drive share link, or a direct link ending in .mp4, .mov or .jpg: ${url.slice(0, 120)}`);
      const size = isUpload(url, acct.id) ? await sizeOf(url) : undefined;
      if (size === null) throw new ToolError("That file isn't in storage. Run upload_file's command first and check that it worked: " + url.slice(-60));
      files.push({ url, type: ext.startsWith("j") ? "image" : "video", size });
    }
  }
  return files;
}

async function save(args, acct) {
  const old = args.id ? await findPost(acct, args.id) : [];
  const before = args.post_again ? await findPost(acct, args.post_again) : []; // a new post, made from one that went out
  if (args.post_again && (args.id || before.some((p) => p.status !== "published"))) throw new ToolError(args.id ? "Pass either id or post_again" : "That one hasn't been posted yet. Change it with its id instead.");
  const open = before.length ? before : old.filter(isOpen), done = old.filter((p) => !isOpen(p)).map(platformOf);
  if (old.length && !open.length) throw new ToolError(old.some((p) => p.status === "publishing") ? "This post is going out right now" : "That was already posted, so it can't be changed here");
  const was = (platform) => open.find((p) => platformOf(p) === platform);
  const base = was("instagram") ?? was("youtube") ?? {};
  if (args.auto_dm_id && !(await store.getAutomations(acct.id)).some((a) => a.id === args.auto_dm_id)) throw new ToolError(`No auto-DM with id "${args.auto_dm_id}" on this brand. Use list_auto_dms.`);
  if (args.platforms && (!args.platforms.length || args.platforms.some((p) => !["instagram", "youtube"].includes(p)))) throw new ToolError('"platforms" is a list of "instagram" and/or "youtube"');
  if (args.platforms?.some((p) => done.includes(p))) throw new ToolError(`It's already on ${done.join(" and ")}. Leave that platform out.`);

  const story = args.story ?? base.kind === "story";
  const channel = await getChannel(acct.id), hasInstagram = acct.ig !== null;
  // Unless told otherwise, a new post goes everywhere it can.
  let to = args.platforms ?? (open.length ? open.map(platformOf) : [hasInstagram && "instagram", channel && !story && "youtube"].filter(Boolean));
  if (!to.length) throw new ToolError("This brand has no Instagram or YouTube connected yet. Connect one in the InstaDM dashboard → Brands.");
  const at = args.at ? readTime(args.at) : (before.length ? null : (base.at ?? null));
  const draft = args.draft ?? (old.length > 0 && open.every((p) => p.status === "draft"));
  if (!draft && !at) throw new ToolError('Say when to post it with "at", or set draft to true');

  const copied = [];
  try {
    const files = args.files ? await getFiles(acct, args.files, story ? "story" : to.includes("instagram") ? "post" : "youtube", copied) : before.length ? await filesAgain(acct, before.map((p) => p.id)) : (base.files ?? []);
    if (before.length && !files.length && !draft) throw new ToolError("The files of that post were deleted a day after posting, and Instagram couldn't give them back. Ask the user for the video again and pass it as files.");
    let note;
    // YouTube takes one video from our own storage; anything else is for Instagram only.
    const fits = files.length === 1 && files[0].type === "video";
    if (!args.platforms && !old.length && to.length === 2 && files.length && !fits) {
      to = ["instagram"];
      note = "Instagram only, because YouTube takes one video.";
    }
    const caption = args.caption ?? base.caption ?? "";
    // The group is the id Claude sees; a post saved alone in the dashboard may not have one.
    const group = old.find((p) => p.group)?.group ?? (!old.length || to.length > 1 ? crypto.randomUUID() : undefined);
    // What was made from the old caption follows the new one; what someone wrote stays.
    const wasIg = was("instagram"), wasYt = was("youtube");
    const title = args.youtube_title ?? (wasYt?.title && wasYt.title !== titleFrom((wasIg ?? wasYt).caption) ? wasYt.title : titleFrom(caption));
    const description = args.youtube_description ?? (wasIg && wasYt && wasIg.caption !== wasYt.caption ? wasYt.caption : caption);
    const aiContent = args.ai_content ?? open.some((p) => p.aiContent);
    const posts = to.map((platform) => ({
      id: before.length ? undefined : was(platform)?.id, group, platform, draft, at, files, aiContent,
      caption: platform === "youtube" ? description : caption,
      kind: story && platform === "instagram" ? "story" : "post",
      ...(platform === "youtube"
        ? { title, madeForKids: args.made_for_kids ?? wasYt?.madeForKids }
        : { automationId: args.auto_dm_id === "" ? null : (args.auto_dm_id ?? was("instagram")?.automationId), shareToFeed: was("instagram")?.shareToFeed }),
    }));
    ok(await savePosts(acct, posts, (before.length ? [] : open).filter((p) => !to.includes(platformOf(p))).map((p) => p.id)));
    const id = group ?? args.id;
    const post = await saved(acct, id);
    await store.logActivity(acct.id, { type: "claude_post", automation: nameOf(await findPost(acct, id)), ok: true });
    return { saved: post, ...(note ? { note } : {}) };
  } catch (e) {
    await deleteFiles(acct.id, copied); // nothing kept from a post that wasn't saved
    throw e;
  }
}

export const POST_TOOLS = [
  {
    name: "list_posts",
    description: "See a brand's schedule: planned posts, drafts, failures with their reason, recent posts, its usual posting times and the next free ones.",
    inputSchema: schema({ account }, ["account"]),
    annotations: READ,
    run: async (_, acct) => {
      const [posts, settings, channel] = await Promise.all([store.getPosts(acct.id), store.getSettings(acct.id), getChannel(acct.id)]);
      const all = [...bundles(posts)].sort(([, x], [, y]) => (Date.parse(timeOf(x)) || 0) - (Date.parse(timeOf(y)) || 0));
      const isDone = ([, b]) => b.every((p) => p.status === "published");
      return {
        brand: acct.brand ?? acct.username ?? acct.id,
        instagram: acct.username ?? (acct.ig === null ? "not connected" : acct.ig),
        youtube: channel?.title ?? "not connected",
        uploads_and_drive_links_work: uploadsReady(),
        now: local(Date.now()),
        posting_times: settings.postingTimes,
        next_free_times: freeTimes(settings.postingTimes, posts),
        planned: all.filter((x) => !isDone(x)).map(([id, b]) => present(id, b)),
        posted: all.filter(isDone).slice(-15).reverse().map(([id, b]) => present(id, b)),
      };
    },
  },
  {
    name: "schedule_post",
    description:
      "Schedule a post for a brand, or change one by passing its id (only the fields you pass change). One video goes to both its Instagram and YouTube unless you choose platforms. It goes public by itself at that time, so confirm the brand, time, caption and platforms with the user first.",
    inputSchema: schema(
      {
        account,
        id: { ...S, description: "From list_posts. Leave out to make a new post" },
        post_again: { ...S, description: "The id of a posted one, to post it again: makes a new post with the same files and text. Give at too, or draft: true" },
        files: { ...IDS, description: "URLs from upload_file, Google Drive share links (anyone with the link can view), or direct https links ending in .mp4, .mov or .jpg. One video, one photo, or up to 20 for an Instagram carousel. YouTube needs an uploaded file or a Drive link" },
        caption: { ...S, description: "Instagram caption, up to 2200 characters. Also the YouTube description unless you give one" },
        at: { ...S, description: "When it goes public, with UTC offset, e.g. 2030-01-05T19:30:00+05:30. Prefer one of next_free_times" },
        platforms: { type: "array", items: { type: "string", enum: ["instagram", "youtube"] }, description: "Default: every one the brand has connected" },
        youtube_title: { ...S, description: "Up to 100 characters. Default: the caption's first line" },
        youtube_description: { ...S, description: "Up to 5000 characters. Auto-DMs only work on Instagram, so if the caption says \"comment X and I'll DM you\", write a YouTube version without it" },
        story: { ...B, description: "Post it as an Instagram story" },
        auto_dm_id: { ...S, description: "Auto-DM to run on the Instagram post once it's up. \"\" for none" },
        made_for_kids: { ...B, description: "YouTube: made for kids" },
        ai_content: { ...B, description: "Adds the AI label on both platforms: it has realistic AI-made or altered people, voices or events" },
        draft: { ...B, description: "true saves it without posting. false schedules a draft. On a planned post, true moves it back to drafts" },
      },
      ["account"]
    ),
    annotations: WRITE,
    run: save,
  },
  {
    name: "publish_post_now",
    description: "Post a planned, drafted or failed post straight away. After a failure, only the platform that failed is sent again. It goes public within minutes, so confirm with the user first.",
    inputSchema: schema({ account, id: S }, ["account", "id"]),
    annotations: WRITE,
    run: async ({ id }, acct) => {
      const b = await findPost(acct, id), failed = b.filter((p) => p.status === "failed"), list = failed.length ? failed : b.filter(isOpen);
      if (!list.length) throw new ToolError("That was already posted, or is going out right now");
      if (acct.ig === null && list.some((p) => platformOf(p) === "instagram")) throw new ToolError("Connect Instagram to this brand first");
      ok(await forEach(list.map((p) => p.id), (x) => publishNow(acct, x)));
      await store.logActivity(acct.id, { type: "claude_post", automation: nameOf(b), ok: true });
      return { posting: await saved(acct, id) };
    },
  },
  {
    name: "delete_post",
    description: "Delete a planned post, draft or failure with its files. Anything already on Instagram or YouTube stays there.",
    inputSchema: schema({ account, id: S }, ["account", "id"]),
    annotations: WRITE,
    run: async ({ id }, acct) => {
      const b = await findPost(acct, id), open = b.filter(isOpen);
      if (!open.length) throw new ToolError("That was already posted. Delete it in Instagram or YouTube itself.");
      ok(await forEach(open.map((p) => p.id), (x) => deletePost(acct, x)));
      await store.logActivity(acct.id, { type: "claude_post_delete", automation: nameOf(b), ok: true });
      return { deleted: nameOf(b), platforms: open.map(platformOf) };
    },
  },
];
