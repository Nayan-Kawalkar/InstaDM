// "Connect Instagram": the account's owner logs in at Instagram and allows
// access, so nobody copies a token. Also keeps those 60-day tokens alive.
import { claimOnce } from "./store.js";
import { getAccounts, replaceToken, saveAccount } from "./accounts.js";
import { identifyToken, subscribeToEvents } from "./instagram.js";
import { signIn } from "./signin.js";

export const PATH = "/api/accounts"; // where Instagram sends people back (the free plan has no room for another function)
export const instagramSignIn = signIn("instagram", PATH);

const NEEDED = ["basic", "manage_comments", "manage_messages", "content_publish"].map((s) => "instagram_business_" + s);
const SCOPES = [...NEEDED, "instagram_business_manage_insights"]; // without insights only some numbers are missing
const DAY = 24 * 3600_000;
const RENEW_AFTER = 7 * DAY; // they last 60 days, so there are many chances

const appId = () => (process.env.INSTAGRAM_APP_ID ?? "").trim();
const appSecret = () => (process.env.INSTAGRAM_APP_SECRET ?? "").trim();
export const instagramReady = () => Boolean(appId() && appSecret());

export function instagramUrl(redirectUri, state) {
  const u = new URL("https://www.instagram.com/oauth/authorize");
  // force_reauth: otherwise Instagram quietly uses whichever account this browser is logged in to.
  u.search = new URLSearchParams({ client_id: appId(), redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(","), state, force_reauth: "true" });
  return u.href;
}

async function ask(url, init = {}) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data, error: data.error_message ?? data.error?.message ?? `HTTP ${res.status}`, code: data.error?.code };
}

/** Finishes the login. Returns a short code the dashboard explains. */
export async function connectInstagram(brandId, code, redirectUri) {
  const first = await ask("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    body: new URLSearchParams({ client_id: appId(), client_secret: appSecret(), grant_type: "authorization_code", redirect_uri: redirectUri, code: code.replace(/#_$/, "") }),
  });
  const short = first.data.data?.[0] ?? first.data;
  if (!first.ok || !short.access_token) {
    console.error("Instagram login:", first.error);
    return /secret|client|platform app/i.test(first.error) ? "secret" : "failed";
  }
  const allowed = [short.permissions ?? []].flat().join(",").split(/[\s,]+/).filter(Boolean);
  if (allowed.length && !NEEDED.every((s) => allowed.includes(s))) return "permission";

  const long = await ask("https://graph.instagram.com/access_token?" + new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: appSecret(), access_token: short.access_token }));
  if (!long.ok || !long.data.access_token) {
    console.error("Instagram long-lived token:", long.error);
    return /secret/i.test(long.error) ? "secret" : "failed";
  }
  const token = long.data.access_token;
  const found = await identifyToken(token);
  if (!found.ok) {
    console.error("Instagram account:", found.error);
    return "failed";
  }

  const accounts = await getAccounts();
  const brand = accounts.find((a) => a.id === brandId);
  if (!brand) return "nobrand"; // removed in the meantime
  if (brand.ig && brand.ig !== found.id) return "different";
  if (accounts.some((a) => a.ig === found.id && a.id !== brand.id)) return "taken";
  await saveAccount({ id: brand.id, ig: found.id, token, username: found.username, name: found.name, picture: found.profile_picture_url });
  const events = await subscribeToEvents({ ig: found.id, token });
  if (!events.ok) console.error("Instagram events:", events.error);
  return events.ok ? "connected" : "noevents";
}

/** Gives stored Instagram Login tokens another 60 days. Runs with the scheduler. */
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
