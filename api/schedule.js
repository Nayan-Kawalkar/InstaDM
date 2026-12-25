// Scheduled posts for the dashboard.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { deleteFiles, deletePost, forEach, lastTick, publishNow, savePosts, swapTimes } from "../lib/posts.js";
import { uploadsReady } from "../lib/files.js";
import { getPosts, storageConfigured } from "../lib/store.js";
import { getChannel, youtubeReady } from "../lib/youtube.js";

const publicPost = ({ container, children, preparedAt, tries, session, size, ...p }) => p;

async function snapshot(acct) {
  const [posts, channel, tick] = await Promise.all([getPosts(acct.id), getChannel(acct.id), lastTick()]);
  return { accountId: acct.id, posts: posts.map(publicPost), uploads: uploadsReady(), youtube: { ready: youtubeReady(), channel }, lastTick: tick };
}

export async function GET(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, new URL(request.url).searchParams.get("account"));
    return acct ? json(await snapshot(acct)) : json({ error: "Account not found" }, 404);
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

// POST { account, action: "save" | "swap" | "delete" | "publishNow" | "discardFiles", ... }
// A post for both platforms is two posts, so delete and publishNow take `ids`.
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, body.account);
    if (!acct) return json({ error: "Account not found" }, 404);
    if (process.env.VERCEL && !storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
    const ids = [body.ids ?? body.id ?? []].flat().slice(0, 2);
    let r = {};
    switch (body.action) {
      case "save":
        r = await savePosts(acct, body.posts ?? [body.post ?? {}], [body.remove ?? []].flat().slice(0, 2));
        break;
      case "swap": // two posts trade times
        r = await swapTimes(acct, [body.first ?? []].flat(), [body.second ?? []].flat());
        break;
      case "publishNow":
        r = await forEach(ids, (id) => publishNow(acct, id));
        break;
      case "delete":
        r = await forEach(ids, (id) => deletePost(acct, id));
        break;
      case "discardFiles": // uploaded, then removed from the form
        await deleteFiles(acct.id, (body.urls ?? []).filter((u) => URL.canParse(u)).map((url) => ({ url })));
        break;
      default:
        return json({ error: "Unknown action" }, 400);
    }
    return r.error ? json({ error: r.error }, r.status) : json(await snapshot(acct));
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
