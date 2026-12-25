// "Connect Instagram": the account's owner logs in and allows access, so nobody
// copies a token. This is Meta's "Unified login" (Instagram or Facebook), the
// only one newer Meta apps have. Its tokens (EAA…) are set to never expire.
// Pasted Instagram Login tokens (IGAA…) last 60 days; renewTokens() keeps them alive.
import { claimOnce } from "./store.js";
import { getAccounts, replaceToken, saveAccount } from "./accounts.js";
import { graphBase, subscribeToEvents } from "./instagram.js";
import { signIn } from "./signin.js";

export const PATH = "/api/accounts"; // where Meta sends people back (the free plan has no room for another function)
export const instagramSignIn = signIn("instagram", PATH);

const GRAPH = graphBase("EAA");
const NEEDED = ["instagram_basic", "instagram_manage_comments", "instagram_manage_messages", "instagram_content_publish"];
const DAY = 24 * 3600_000;
const RENEW_AFTER = 7 * DAY; // they last 60 days, so there are many chances

const env = (name) => (process.env[name] ?? "").trim();
export const instagramReady = () => Boolean(env("META_APP_ID") && env("META_APP_SECRET") && env("META_CONFIG_ID"));

export function instagramUrl(redirectUri, state) {
  const u = new URL("https://www.facebook.com/dialog/oauth");
  // prompt=login: otherwise Facebook quietly continues as whoever this browser is logged in as.
  u.search = new URLSearchParams({ client_id: env("META_APP_ID"), config_id: env("META_CONFIG_ID"), redirect_uri: redirectUri, response_type: "code", override_default_response_type: "true", prompt: "login", state });
  return u.href;
}

async function ask(url, token) {
  const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data, error: data.error?.message ?? `HTTP ${res.status}` };
}

/** Finishes the login. Returns a short code the dashboard explains. */
export async function connectInstagram(brandId, code, redirectUri) {
  const got = await ask(`${GRAPH}/oauth/access_token?` + new URLSearchParams({ client_id: env("META_APP_ID"), client_secret: env("META_APP_SECRET"), redirect_uri: redirectUri, code }));
  const token = got.data.access_token;
  if (!got.ok || !token) {
    console.error("Instagram login:", got.error);
    return /client secret|validating application/i.test(got.error) ? "secret" : "failed";
  }
  // Meta doesn't promise this list for this kind of token, so only a clear "no" counts.
  const perms = await ask(`${GRAPH}/me/permissions`, token);
  if (perms.ok && (perms.data.data ?? []).some((x) => NEEDED.includes(x.permission) && x.status === "declined")) return "permission";

  const shared = await ask(`${GRAPH}/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url&limit=100`, token);
  if (!shared.ok) {
    console.error("Instagram accounts:", shared.error);
    return "failed";
  }
  const found = (shared.data.data ?? []).map((a) => ({ ...a, id: String(a.id) }));
  if (!found.length) return "noaccount";

  const accounts = await getAccounts();
  const brand = accounts.find((a) => a.id === brandId);
  if (!brand) return "nobrand"; // removed in the meantime
  // One login can share several accounts. Never guess which one is this brand's.
  const free = found.filter((f) => (brand.ig ? f.id === brand.ig : !accounts.some((a) => a.ig === f.id)));
  if (!free.length) return brand.ig ? "different" : "taken";
  if (free.length > 1) return "several";
  const [mine] = free;
  await saveAccount({ id: brand.id, ig: mine.id, token, username: mine.username, name: mine.name, picture: mine.profile_picture_url });
  const events = await subscribeToEvents({ ig: mine.id, token });
  if (!events.ok) console.error("Instagram events:", events.error);
  return events.ok ? "connected" : "noevents";
}

/** Gives stored IGAA tokens another 60 days. Runs with the scheduler. */
export async function renewTokens(now = Date.now()) {
  for (const a of await getAccounts()) {
    // addedAt is missing for the account that lives only in Vercel's settings; that token isn't ours to replace.
    if (!a.addedAt || !a.token || a.token.startsWith("EAA")) continue;
    if (now - Date.parse(a.tokenAt ?? a.addedAt) < RENEW_AFTER) continue;
    if (!(await claimOnce(`renew:${a.id}:${Math.floor(now / DAY)}`, 2 * 24 * 3600))) continue; // one try a day
    try {
      const r = await ask("https://graph.instagram.com/refresh_access_token?" + new URLSearchParams({ grant_type: "ig_refresh_token", access_token: a.token }));
      if (r.ok && r.data.access_token) await replaceToken(a.id, a.token, r.data.access_token);
      else console.error(`Couldn't renew the Instagram token of ${a.username ?? a.id}:`, r.error);
    } catch (e) {
      console.error(`Couldn't renew the Instagram token of ${a.username ?? a.id}:`, e.message);
    }
  }
}
