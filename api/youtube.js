// Connecting a YouTube channel.
//   GET ?account=ID         → sends the browser to Google to sign in
//   GET ?code=…&state=…     → Google sends the browser back here
//   POST { account }        → disconnects
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { addressOf, redirectTo } from "../lib/signin.js";
import { connect, disconnect, signInUrl, youtubeReady, youtubeSignIn } from "../lib/youtube.js";

export async function GET(request) {
  const url = new URL(request.url);
  const here = addressOf(url, "/api/youtube");
  const q = url.searchParams;
  if (q.has("state")) {
    const back = (result) => redirectTo(`/?youtube=${result}#accounts`, youtubeSignIn.end);
    try {
      const acctId = youtubeSignIn.startedFor(request, q.get("state"));
      if (!acctId) return back("expired");
      if (!q.get("code")) return back("cancelled");
      return back((await connect(acctId, q.get("code"), here)) ?? "connected");
    } catch (e) {
      console.error("YouTube sign-in:", e);
      return back("error"); // our side, e.g. storage or a timeout
    }
  }
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, q.get("account"));
    if (!acct) return json({ error: "Account not found" }, 404);
    if (!youtubeReady()) return json({ error: "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first" }, 409);
    const { state, cookie } = youtubeSignIn.start(acct.id);
    return redirectTo(signInUrl(here, state), cookie);
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

export async function POST(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, (await request.json().catch(() => ({}))).account);
    if (!acct) return json({ error: "Account not found" }, 404);
    await disconnect(acct.id);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
