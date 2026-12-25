// Scheduled posts for the dashboard.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { deleteFiles, deletePost, lastTick, publishNow, savePosts, uploadsReady } from "../lib/posts.js";
import { getPosts, storageConfigured } from "../lib/store.js";
import { getChannel, youtubeReady } from "../lib/youtube.js";

const publicPost = ({ container, children, preparedAt, tries, session, size, ...p }) => p;

const snapshot = async (acct) => ({
  accountId: acct.id,
  posts: (await getPosts(acct.id)).map(publicPost),
  uploads: uploadsReady(),
  youtube: { ready: youtubeReady(), channel: await getChannel(acct.id) },
  lastTick: await lastTick(),
});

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

// POST { account, action: "save" | "delete" | "publishNow" | "discardFiles", ... }
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, body.account);
    if (!acct) return json({ error: "Account not found" }, 404);
    if (process.env.VERCEL && !storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
    let r = {};
    switch (body.action) {
      case "save":
        r = await savePosts(acct, body.posts ?? [body.post ?? {}]);
        break;
      case "publishNow":
        r = await publishNow(acct, String(body.id ?? ""));
        break;
      case "delete":
        r = await deletePost(acct, String(body.id ?? ""));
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
