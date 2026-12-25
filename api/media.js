// Your posts, with their numbers. ?platform=youtube gives the connected channel's videos.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { getMedia } from "../lib/instagram.js";
import { matchAccount } from "../lib/accounts.js";
import { getVideos } from "../lib/youtube.js";

export async function GET(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const q = new URL(request.url).searchParams;
    const after = q.get("after") ?? undefined;
    const acct = matchAccount(who.accounts, q.get("account"));
    if (!acct) return json({ error: "Account not found" }, 404);
    const r = q.get("platform") === "youtube" ? await getVideos(acct.id, after) : await getMedia(acct, { after, limit: 30 });
    return json(r, r.ok ? 200 : 502);
  } catch (e) {
    return json({ error: e.message }, 502);
  }
}
