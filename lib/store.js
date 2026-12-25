// Persistent storage for automations, settings, stats and the activity log.
//
// Uses Upstash Redis over its REST API (free tier, no npm packages needed).
// Connect it in Vercel → Storage → Upstash (Redis) → Connect to project; Vercel
// then adds KV_REST_API_URL / KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_*) for you.
//
// Without those env vars it falls back to in-memory storage seeded from
// config.js — fine for local testing, but NOT saved between requests on Vercel.

import { rules as configRules, sendResourceIfFollowCheckFails } from "../config.js";
import { normalizeAutomation, fromLegacyRule } from "./automations.js";

const P = "instadm:";

// Every account has its own automations, settings, stats and activity. The first
// account (from before multi-account support) keeps its original key names, so
// its data needs no migration; the others live under "instadm:acct:<id>:".
let primaryCache = null;
export async function primaryId() {
  if (primaryCache) return primaryCache;
  const key = P + "primary";
  const envId = (process.env.IG_USER_ID ?? "").trim();
  if (storageConfigured()) {
    [, primaryCache] = await Promise.all([envId && redis("SET", key, envId, "NX"), redis("GET", key)]);
  } else {
    if (envId && !mem.kv.has(key)) mem.kv.set(key, envId);
    primaryCache = mem.kv.get(key) ?? null;
  }
  return primaryCache;
}
async function keysFor(accountId) {
  if (!accountId) throw new Error("No Instagram account selected");
  const base = String(accountId) === (await primaryId()) ? P : `${P}acct:${accountId}:`;
  return {
    automations: base + "automations",
    settings: base + "settings",
    activity: base + "activity",
    stats: base + "stats",
    daily: base + "daily:", // + "YYYY-MM"
    dailySince: base + "dailySince",
    posts: base + "posts", // hash: post ID → scheduled post
  };
}

// Days are counted in this time zone, so "today" matches the owner's day.
export const ZONE = process.env.STATS_TIMEZONE || "Asia/Kolkata";
export const dayOf = (t = Date.now()) => new Date(t).toLocaleDateString("en-CA", { timeZone: ZONE });
const ACTIVITY_MAX = 200;

const redisUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const redisToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const storageConfigured = () => Boolean(redisUrl() && redisToken());

// Commands asked for in the same moment travel together, in order, as one request.
let waiting = null;
function redis(...command) {
  if (!waiting) {
    waiting = [];
    queueMicrotask(() => {
      const batch = waiting;
      waiting = null;
      void sendBatch(batch);
    });
  }
  return new Promise((done, fail) => waiting.push({ command, done, fail }));
}
async function sendBatch(batch) {
  try {
    if (batch.length === 1) return batch[0].done(await ask(batch[0].command));
    const answers = await ask(batch.map((x) => x.command), "/pipeline");
    batch.forEach((x, i) => (answers[i]?.error || !answers[i] ? x.fail(new Error(`Redis ${x.command[0]} failed: ${answers[i]?.error ?? "no answer"}`)) : x.done(answers[i].result)));
  } catch (e) {
    for (const x of batch) x.fail(e);
  }
}
async function ask(command, path = "") {
  const res = await fetch(redisUrl().replace(/\/$/, "") + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${redisToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error(`Redis ${path ? "batch" : command[0]} failed: ${data.error ?? res.status}`);
  return path ? data : data.result;
}

// ---------- in-memory fallback ----------
const mem = (globalThis.__instadmMem ??= {
  kv: new Map(),
  lists: new Map(),
  hashes: new Map(),
});

function seedMemory() {
  if (mem.kv.has(P + "automations")) return;
  mem.kv.set(P + "automations", JSON.stringify(configRules.map(fromLegacyRule)));
  mem.kv.set(P + "settings", JSON.stringify({ sendResourceIfFollowCheckFails }));
}

async function getRaw(key) {
  if (storageConfigured()) return redis("GET", key);
  seedMemory();
  return mem.kv.get(key) ?? null;
}
async function setRaw(key, value) {
  if (storageConfigured()) return redis("SET", key, value);
  mem.kv.set(key, value);
}

// Values shared by all accounts (the account list, the Claude key).
export const getShared = (name) => getRaw(P + name);
export const setShared = (name, value) => setRaw(P + name, value);
export async function deleteShared(name) {
  if (storageConfigured()) await redis("DEL", P + name);
  else mem.kv.delete(P + name);
}

// ---------- automations ----------
export async function getAutomations(acctId) {
  const KEYS = await keysFor(acctId);
  const raw = await getRaw(KEYS.automations);
  if (!raw) return [];
  try {
    return JSON.parse(raw).map(normalizeAutomation);
  } catch {
    return [];
  }
}

export async function saveAutomations(acctId, list) {
  const KEYS = await keysFor(acctId);
  await setRaw(KEYS.automations, JSON.stringify(list.map(normalizeAutomation)));
}

export async function upsertAutomation(acctId, input) {
  const list = await getAutomations(acctId);
  const now = new Date().toISOString();
  const a = normalizeAutomation({ ...input, updatedAt: now });
  const i = list.findIndex((x) => x.id === a.id);
  if (i >= 0) list[i] = { ...a, createdAt: list[i].createdAt ?? now };
  else list.push({ ...a, createdAt: now });
  await saveAutomations(acctId, list);
  return a;
}

export async function deleteAutomation(acctId, id) {
  const list = await getAutomations(acctId);
  await saveAutomations(acctId, list.filter((a) => a.id !== id));
}

// ---------- settings ----------
export const DEFAULT_SETTINGS = {
  paused: false, // master switch: true = bot ignores everything
  sendResourceIfFollowCheckFails: true,
  postingTimes: ["09:00", "19:30"], // the schedule's daily slots, in the viewer's time zone
};
const cleanTimes = (list) => [...new Set((Array.isArray(list) ? list : []).filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))].sort().slice(0, 6);

export async function getSettings(acctId) {
  const KEYS = await keysFor(acctId);
  const raw = await getRaw(KEYS.settings);
  let s = {};
  try {
    s = raw ? JSON.parse(raw) : {};
  } catch {}
  return { ...DEFAULT_SETTINGS, ...s };
}

export async function saveSettings(acctId, input) {
  const KEYS = await keysFor(acctId);
  const s = { ...(await getSettings(acctId)) };
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in input && k !== "postingTimes") s[k] = Boolean(input[k]);
  if ("postingTimes" in input && cleanTimes(input.postingTimes).length) s.postingTimes = cleanTimes(input.postingTimes);
  await setRaw(KEYS.settings, JSON.stringify(s));
  return s;
}

// ---------- stats (per automation counters) ----------
export async function incrStat(acctId, automationId, field) {
  const KEYS = await keysFor(acctId);
  const f = `${automationId}:${field}`;
  const day = dayOf();
  const month = KEYS.daily + day.slice(0, 7);
  try {
    if (storageConfigured()) {
      await Promise.all([
        redis("HINCRBY", KEYS.stats, f, 1),
        redis("SET", KEYS.dailySince, new Date().toISOString(), "NX"),
        redis("HINCRBY", month, `${day}:${f}`, 1).then(() => redis("EXPIRE", month, 400 * 86400)),
      ]);
      return;
    }
    if (!mem.kv.has(KEYS.dailySince)) mem.kv.set(KEYS.dailySince, new Date().toISOString());
    for (const [k, name] of [[KEYS.stats, f], [month, `${day}:${f}`]]) {
      const h = mem.hashes.get(k) ?? new Map();
      h.set(name, (h.get(name) ?? 0) + 1);
      mem.hashes.set(k, h);
    }
  } catch (e) {
    console.error(e.message);
  }
}

// Returns { [automationId]: { comments, openers, followPrompts, delivered } }
export async function getStats(acctId) {
  const KEYS = await keysFor(acctId);
  let flat = [];
  if (storageConfigured()) flat = (await redis("HGETALL", KEYS.stats)) ?? [];
  else for (const [k, v] of mem.hashes.get(KEYS.stats) ?? []) flat.push(k, v);
  const out = {};
  for (let i = 0; i < flat.length; i += 2) {
    const [id, field] = String(flat[i]).split(":");
    (out[id] ??= {})[field] = Number(flat[i + 1]) || 0;
  }
  return out;
}

// Counts per day for the last `days` days: { [date]: { [automationId]: { comments, ... } } }.
// Days from before daily counting began are filled in from the activity log.
export async function getDaily(acctId, days = 180) {
  const KEYS = await keysFor(acctId);
  const first = dayOf(Date.now() - (days - 1) * 86400_000);
  const out = {};
  const add = (day, id, field, n) => {
    if (day >= first) ((out[day] ??= {})[id] ??= {})[field] = (out[day][id][field] ?? 0) + n;
  };
  const months = [];
  for (let [y, m] = first.split("-").map(Number), end = dayOf().slice(0, 7); ; m === 12 ? (y++, (m = 1)) : m++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    months.push(key);
    if (key >= end) break;
  }
  const hashes = await Promise.all(
    months.map(async (m) => (storageConfigured() ? (await redis("HGETALL", KEYS.daily + m)) ?? [] : [...(mem.hashes.get(KEYS.daily + m) ?? [])].flat()))
  );
  for (const flat of hashes)
    for (let i = 0; i < flat.length; i += 2) {
      const [day, id, field] = String(flat[i]).split(":");
      add(day, id, field, Number(flat[i + 1]) || 0);
    }
  const since = storageConfigured() ? await redis("GET", KEYS.dailySince) : mem.kv.get(KEYS.dailySince);
  for (const e of await getActivity(acctId, ACTIVITY_MAX)) {
    if (!e.automationId || (since && e.t >= since)) continue;
    const day = dayOf(e.t);
    if (e.type === "opener" || (e.type === "delivered" && e.text !== undefined)) add(day, e.automationId, "comments", 1);
    const field = { opener: "openers", delivered: "delivered", follow_prompt: "followPrompts" }[e.type];
    if (field && e.ok) add(day, e.automationId, field, 1);
  }
  return out;
}

// ---------- activity log ----------
export async function logActivity(acctId, event) {
  const KEYS = await keysFor(acctId);
  const e = JSON.stringify({ t: new Date().toISOString(), ...event });
  try {
    if (storageConfigured()) {
      await redis("LPUSH", KEYS.activity, e);
      await redis("LTRIM", KEYS.activity, 0, ACTIVITY_MAX - 1);
    } else {
      const l = mem.lists.get(KEYS.activity) ?? [];
      l.unshift(e);
      mem.lists.set(KEYS.activity, l.slice(0, ACTIVITY_MAX));
    }
  } catch (err) {
    console.error(err.message);
  }
}

export async function getActivity(acctId, limit = 50) {
  const KEYS = await keysFor(acctId);
  const raw = storageConfigured()
    ? (await redis("LRANGE", KEYS.activity, 0, limit - 1)) ?? []
    : (mem.lists.get(KEYS.activity) ?? []).slice(0, limit);
  return raw.map((s) => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  }).filter(Boolean);
}

export async function clearActivity(acctId) {
  const KEYS = await keysFor(acctId);
  if (storageConfigured()) await redis("DEL", KEYS.activity);
  else mem.lists.set(KEYS.activity, []);
}

// ---------- scheduled posts ----------
// One hash field per post, so saving one never overwrites another.
export async function getPosts(acctId) {
  const { posts } = await keysFor(acctId);
  const raw = storageConfigured() ? (await redis("HVALS", posts)) ?? [] : [...(mem.hashes.get(posts)?.values() ?? [])];
  return raw.map((s) => JSON.parse(s));
}
export async function getPost(acctId, id) {
  const { posts } = await keysFor(acctId);
  const raw = storageConfigured() ? await redis("HGET", posts, id) : mem.hashes.get(posts)?.get(id);
  return raw ? JSON.parse(raw) : null;
}
export async function putPost(acctId, post) {
  const { posts } = await keysFor(acctId);
  const raw = JSON.stringify(post);
  if (storageConfigured()) await redis("HSET", posts, post.id, raw);
  else mem.hashes.set(posts, (mem.hashes.get(posts) ?? new Map()).set(post.id, raw));
  return post;
}
export async function removePost(acctId, id) {
  const { posts } = await keysFor(acctId);
  if (storageConfigured()) await redis("HDEL", posts, id);
  else mem.hashes.get(posts)?.delete(id);
}

// Runs `fn` only if nobody else is working on the same thing. Returns null if
// somebody is. Unlike claimOnce, a storage error throws: never risk posting twice.
export async function withLock(name, seconds, fn) {
  const key = P + "lock:" + name;
  if (storageConfigured()) {
    if ((await redis("SET", key, "1", "NX", "EX", seconds)) !== "OK") return null;
  } else if (mem.kv.has(key)) return null;
  else mem.kv.set(key, "1");
  try {
    return await fn();
  } finally {
    await deleteShared("lock:" + name).catch((e) => console.error(e.message));
  }
}

// ---------- webhook heartbeat (no personal data) ----------
// kind: "comment" | "message" | "postback" | "other" | "bad_signature"
export async function recordWebhook(kind) {
  const key = P + "heartbeat";
  const now = new Date().toISOString();
  try {
    if (storageConfigured()) {
      await redis("HSET", key, `last_${kind}`, now, "last_any", now);
      await redis("HINCRBY", key, `count_${kind}`, 1);
    } else {
      const h = mem.hashes.get(key) ?? new Map();
      h.set(`last_${kind}`, now).set("last_any", now).set(`count_${kind}`, (h.get(`count_${kind}`) ?? 0) + 1);
      mem.hashes.set(key, h);
    }
  } catch (e) {
    console.error(e.message);
  }
}

export async function getHeartbeat() {
  const key = P + "heartbeat";
  const flat = storageConfigured() ? (await redis("HGETALL", key)) ?? [] : [...(mem.hashes.get(key) ?? [])].flat();
  const out = {};
  for (let i = 0; i < flat.length; i += 2) out[flat[i]] = /^count_/.test(flat[i]) ? Number(flat[i + 1]) : flat[i + 1];
  return out;
}

// Events for an Instagram account that hasn't been added here. Shown in the
// dashboard, so a missing or mistyped account ID is easy to spot.
export async function recordUnknownAccount(id) {
  const key = P + "unknown";
  const now = new Date().toISOString();
  try {
    if (storageConfigured()) await redis("HSET", key, String(id), now);
    else mem.hashes.set(key, (mem.hashes.get(key) ?? new Map()).set(String(id), now));
  } catch (e) {
    console.error(e.message);
  }
}
export async function getUnknownAccounts() {
  const key = P + "unknown";
  const flat = storageConfigured() ? (await redis("HGETALL", key)) ?? [] : [...(mem.hashes.get(key) ?? [])].flat();
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push({ id: flat[i], lastSeen: flat[i + 1] });
  return out;
}

// ---------- de-duplication (Meta may deliver the same webhook twice) ----------
export async function claimOnce(id, ttlSeconds = 3 * 24 * 3600) {
  const key = P + "seen:" + id;
  try {
    if (storageConfigured()) return (await redis("SET", key, "1", "NX", "EX", ttlSeconds)) === "OK";
    if (mem.kv.has(key)) return false;
    mem.kv.set(key, "1");
    return true;
  } catch (e) {
    console.error(e.message);
    return true; // if storage hiccups, process rather than drop
  }
}
