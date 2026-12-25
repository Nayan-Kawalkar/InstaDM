// YouTube: connecting a channel (Google sign-in) and uploading videos.
// Each InstaDM account can have its own channel. Its refresh token is stored
// encrypted and is never sent to the browser.
import crypto from "node:crypto";
import { decrypt, encrypt, getAccounts } from "./accounts.js";
import { deleteShared, getShared, setShared } from "./store.js";

const SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"];
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const CHUNK = 16 * 1024 * 1024; // YouTube wants multiples of 256 KB
const RECONNECT = "YouTube access has ended. Connect the channel again in Accounts, then try again.";

const clientId = () => (process.env.GOOGLE_CLIENT_ID ?? "").trim();
const clientSecret = () => (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();
export const youtubeReady = () => Boolean(clientId() && clientSecret());

export class YouTubeError extends Error {
  constructor(message, temporary = false) {
    super(message);
    this.temporary = temporary;
  }
}

// ---------- the connection ----------
const key = (acctId) => "youtube:" + acctId;
const read = async (acctId) => JSON.parse((await getShared(key(acctId))) ?? "null");

export async function getChannel(acctId) {
  const c = await read(acctId);
  return c && { id: c.id, title: c.title, picture: c.picture };
}

export function signInUrl(redirectUri, state) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  // offline + consent: Google only hands out a lasting token when it asks again.
  u.search = new URLSearchParams({ client_id: clientId(), redirect_uri: redirectUri, response_type: "code", scope: SCOPES.join(" "), access_type: "offline", prompt: "consent select_account", state });
  return u.href;
}

const tokenRequest = (fields) =>
  fetch(TOKEN_URL, { method: "POST", body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...fields }), signal: AbortSignal.timeout(15_000) });

// Finishes the sign-in. Returns null, or a short code the dashboard explains.
export async function connect(acctId, code, redirectUri) {
  const res = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  const t = await res.json().catch(() => ({}));
  if (!res.ok || !t.access_token || !t.refresh_token) {
    console.error("YouTube sign-in:", t.error, t.error_description);
    return t.error === "invalid_client" ? "secret" : "failed";
  }
  if (!SCOPES.every((s) => String(t.scope ?? "").split(" ").includes(s))) return "permission"; // a box was left unticked
  const r = await fetch("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", { headers: { Authorization: "Bearer " + t.access_token }, signal: AbortSignal.timeout(15_000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("YouTube channel:", data.error?.message);
    return data.error?.errors?.[0]?.reason === "accessNotConfigured" ? "api" : "failed";
  }
  const channel = data.items?.[0];
  if (!channel) return "nochannel";
  await setShared(key(acctId), JSON.stringify({ id: channel.id, title: channel.snippet.title, picture: channel.snippet.thumbnails?.default?.url ?? null, token: encrypt(t.refresh_token), connectedAt: new Date().toISOString() }));
  return null;
}

export async function disconnect(acctId) {
  const mine = await read(acctId);
  await deleteShared(key(acctId));
  if (!mine) return;
  // Ending the permission at Google ends it for every account using this channel.
  for (const a of await getAccounts()) if ((await read(a.id))?.id === mine.id) return;
  const token = decrypt(mine.token);
  if (token) await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10_000) }).catch((e) => console.error("YouTube revoke:", e.message));
}

async function accessToken(acctId) {
  const c = await read(acctId);
  const refresh = c && decrypt(c.token);
  if (!refresh) throw new YouTubeError(RECONNECT);
  const res = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
  const t = await res.json().catch(() => ({}));
  if (t.access_token) return t.access_token;
  if (t.error === "invalid_grant") throw new YouTubeError(RECONNECT);
  throw new YouTubeError(`Google sign-in answered: ${t.error_description || t.error || res.status}`, res.status >= 500 || res.status === 429);
}

// ---------- sign-in protection ----------
// Google sends the person back in a request that carries no login cookie, so a
// short-lived signed cookie remembers which browser started, and for which account.
const COOKIE = "instadm_youtube";
const sign = (s) => crypto.createHmac("sha256", `${process.env.DASHBOARD_PASSWORD}|${process.env.APP_SECRET ?? ""}|instadm-youtube`).update(s).digest("hex");

export function startCookie(acctId) {
  const state = crypto.randomBytes(24).toString("base64url");
  const value = `${Date.now() + 10 * 60_000}.${acctId}.${state}`;
  return { state, cookie: `${COOKIE}=${value}.${sign(value)}; Path=/api/youtube; HttpOnly; Secure; SameSite=Lax; Max-Age=600` };
}
export const endCookie = `${COOKIE}=; Path=/api/youtube; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// The account this browser started connecting, or null.
export function startedFor(request, state) {
  const value = (request.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1] ?? "";
  const [exp, acctId, nonce, sig] = value.split(".");
  const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (!sig || !state || !same(sig, sign(`${exp}.${acctId}.${nonce}`)) || !same(nonce, state) || Number(exp) < Date.now()) return null;
  return acctId;
}

// ---------- the channel's videos, for the dashboard ----------
const SECONDS = { H: 3600, M: 60, S: 1 };
const seconds = (iso = "") => [...iso.matchAll(/(\d+)([HMS])/g)].reduce((n, [, x, unit]) => n + x * SECONDS[unit], 0);
const count = (x) => (x === undefined ? null : Number(x)); // left out when the owner hides it

export async function getVideos(acctId, after) {
  if (!(await getChannel(acctId))) return { ok: true, channel: null, items: [], after: null };
  const token = await accessToken(acctId);
  const get = async (path, params) => {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return {}; // a channel without uploads has no list yet
    if (!res.ok) await check(res);
    return res.json();
  };
  const channel = (await get("channels", { part: "snippet,statistics,contentDetails", mine: "true" })).items?.[0];
  if (!channel) throw new YouTubeError(RECONNECT);
  const list = await get("playlistItems", { part: "contentDetails", playlistId: channel.contentDetails.relatedPlaylists.uploads, maxResults: "30", ...(after ? { pageToken: after } : {}) });
  const ids = (list.items ?? []).map((i) => i.contentDetails.videoId);
  const videos = ids.length ? (await get("videos", { part: "snippet,statistics,status,contentDetails", id: ids.join(",") })).items ?? [] : [];
  const s = channel.statistics ?? {};
  return {
    ok: true,
    channel: { id: channel.id, title: channel.snippet.title, picture: channel.snippet.thumbnails?.default?.url ?? null, subscribers: s.hiddenSubscriberCount ? null : count(s.subscriberCount), views: count(s.viewCount), videos: count(s.videoCount) },
    items: videos.map((v) => ({
      id: v.id,
      title: v.snippet.title,
      thumb: v.snippet.thumbnails?.medium?.url ?? v.snippet.thumbnails?.default?.url ?? null,
      permalink: "https://youtu.be/" + v.id,
      timestamp: v.status?.publishAt ?? v.snippet.publishedAt,
      seconds: seconds(v.contentDetails?.duration),
      // public | unlisted | private | scheduled | refused
      state: ["rejected", "failed"].includes(v.status?.uploadStatus) ? "refused" : v.status?.publishAt ? "scheduled" : v.status?.privacyStatus ?? "public",
      views: count(v.statistics?.viewCount),
      likes: count(v.statistics?.likeCount),
      comments: count(v.statistics?.commentCount),
    })),
    after: list.nextPageToken ?? null,
  };
}

// ---------- uploading ----------
async function check(res) {
  const data = await res.json().catch(() => ({}));
  const reason = data.error?.errors?.[0]?.reason ?? "";
  const known = {
    quotaExceeded: "YouTube's daily limit for this app is used up. It resets at midnight Pacific time.",
    uploadLimitExceeded: "This channel has reached YouTube's daily upload limit. Try again tomorrow.",
    youtubeSignupRequired: "This Google account has no YouTube channel yet.",
    accessNotConfigured: "The YouTube Data API v3 isn't enabled in your Google Cloud project.",
    invalidTitle: "YouTube didn't accept the title.",
    invalidDescription: "YouTube didn't accept the description.",
  };
  if (res.status === 401) throw new YouTubeError(RECONNECT);
  throw new YouTubeError(known[reason] ?? data.error?.message ?? `YouTube answered with error ${res.status}`, res.status >= 500 || res.status === 429 || reason === "rateLimitExceeded");
}

async function newSession(token, post, size) {
  const at = Date.parse(post.at);
  const later = at > Date.now() + 2 * 60_000;
  const res = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": "video/*" },
    body: JSON.stringify({
      snippet: { title: post.title, description: post.caption },
      // Uploaded early as private; YouTube itself makes it public at publishAt.
      status: { ...(later ? { privacyStatus: "private", publishAt: new Date(at).toISOString() } : { privacyStatus: "public" }), selfDeclaredMadeForKids: post.madeForKids, containsSyntheticMedia: post.aiContent },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const session = res.headers.get("location");
  if (!res.ok || !session) await check(res);
  return session;
}

const uploadedBytes = (res) => Number(res.headers.get("range")?.match(/-(\d+)$/)?.[1] ?? -1) + 1;

/**
 * Uploads in pieces for up to `patience` ms. Returns the video once YouTube has
 * all of it, or null to be called again. The upload address is saved through
 * `save`, so a later call, or one after a crash, asks YouTube how far it got
 * and carries on. That also means the same video can't be uploaded twice.
 */
export async function uploadVideo(acctId, post, save, patience) {
  const until = Date.now() + patience;
  const token = await accessToken(acctId);
  const file = post.files[0].url;
  let { session, size } = post;
  const put = (range, body) => fetch(session, { method: "PUT", headers: { Authorization: "Bearer " + token, "Content-Range": range }, body, redirect: "manual", signal: AbortSignal.timeout(90_000) });

  let sent = 0;
  if (session) {
    const res = await put(`bytes */${size}`);
    if (res.ok) return res.json();
    if (res.status === 308) sent = uploadedBytes(res);
    else if (res.status === 404 || res.status === 410) session = null; // expired before it was complete
    else await check(res);
  }
  if (!session) {
    const head = await fetch(file, { method: "HEAD", signal: AbortSignal.timeout(20_000) });
    size = Number(head.headers.get("content-length"));
    if (!head.ok || !size) throw new YouTubeError("The video file couldn't be opened. Upload it again.", head.status >= 500);
    session = await newSession(token, post, size);
    await save({ session, size });
  }
  while (sent < size) {
    if (Date.now() > until) return null;
    const last = Math.min(sent + CHUNK, size) - 1;
    const part = await fetch(file, { headers: { Range: `bytes=${sent}-${last}` }, signal: AbortSignal.timeout(40_000) });
    const bytes = Buffer.from(await part.arrayBuffer());
    if (!part.ok || bytes.length !== last - sent + 1) throw new YouTubeError("The video file couldn't be read.", part.status !== 404);
    const res = await put(`bytes ${sent}-${last}/${size}`, bytes);
    if (res.ok) return res.json();
    if (res.status !== 308) await check(res);
    const next = uploadedBytes(res);
    if (next <= sent) throw new YouTubeError("YouTube isn't taking the video right now.", true);
    sent = next;
  }
  throw new YouTubeError("YouTube didn't confirm the upload.", true);
}
