// Your posts & reels (thumbnails, captions) for the dashboard's reel picker.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { getMedia } from "../lib/instagram.js";
import { matchAccount } from "../lib/accounts.js";

export async function GET(request) {
  const who = await access(request);
  if (!who) return unauthorized();
  const q = new URL(request.url).searchParams;
  const after = q.get("after") ?? undefined;
  const acct = matchAccount(who.accounts, q.get("account"));
  if (!acct) return json({ error: "Account not found" }, 404);
  const r = await getMedia(acct, { after, limit: 30 });
  return json(r, r.ok ? 200 : 502);
}
