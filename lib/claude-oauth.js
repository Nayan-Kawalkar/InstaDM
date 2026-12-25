// Connecting Claude without a key: Claude sends the owner to /connect, they log in,
// choose brands and press Allow. This is OAuth 2.1 with PKCE, as Claude's connectors expect.
//
// Tokens are signed and never stored. What's stored is a list of connections, and every
// request checks it, so "Disconnect" works at once. A new DASHBOARD_PASSWORD ends them all.
import crypto from "node:crypto";
import { json, passwordConfigured } from "./auth.js";
import { access } from "./logins.js";
import { addressOf } from "./signin.js";
import * as store from "./store.js";

const NAME = "claudeApps"; // { [id]: { app, brands, createdAt, lastUsed, turn, turnedAt } }; brands: null is every brand
const ACCESS_SECONDS = 3600, REFRESH_SECONDS = 90 * 24 * 3600, CODE_SECONDS = 120;
const MAX_APPS = 30;

// ---------- signed strings ----------
const secret = () => `${(process.env.DASHBOARD_PASSWORD ?? "").trim()}|${process.env.APP_SECRET ?? ""}|instadm-claude`;
const sign = (kind, body) => crypto.createHmac("sha256", secret()).update(`${kind}.${body}`).digest("base64url");
function seal(kind, data, seconds) {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + seconds * 1000 })).toString("base64url");
  return `${kind}_${body}.${sign(kind, body)}`;
}
function open(kind, given) {
  const [, body, sig] = String(given ?? "").match(new RegExp(`^${kind}_([\\w-]+)\\.([\\w-]+)$`)) ?? [];
  if (!body || !passwordConfigured()) return null;
  const right = Buffer.from(sign(kind, body)), got = Buffer.from(sig);
  if (right.length !== got.length || !crypto.timingSafeEqual(right, got)) return null;
  const data = JSON.parse(Buffer.from(body, "base64url"));
  return data.exp > Date.now() ? data : null;
}

// ---------- the list of connections ----------
const read = async () => JSON.parse((await store.getShared(NAME)) ?? "{}");
/** Changes the list, one change at a time. `edit` returns false to leave it as it was. */
async function change(edit) {
  for (let i = 0; i < 20; i++) {
    const r = await store.withLock(NAME, 10, async () => {
      const all = await read(), result = await edit(all);
      if (result !== false) await store.setShared(NAME, JSON.stringify(all));
      return { result };
    });
    if (r) return r.result;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  throw new Error("InstaDM is busy. Try again in a moment.");
}
export const claudeApps = async () => Object.entries(await read()).map(([id, { app, brands, createdAt, lastUsed }]) => ({ id, app, brands, createdAt, lastUsed })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
export const disconnectClaude = (id) => change((all) => (Object.hasOwn(all, id) ? delete all[id] : false));
/** A removed brand leaves every connection, so it isn't open again if it comes back. */
export const forgetBrand = (brandId) => change((all) => {
  let touched = false;
  for (const [id, a] of Object.entries(all)) {
    if (!a.brands?.includes(brandId)) continue;
    touched = true;
    a.brands = a.brands.filter((b) => b !== brandId);
    if (!a.brands.length) delete all[id];
  }
  return touched;
});

/** null for anything but a working access token, otherwise { brands }. */
export async function checkClaudeToken(token) {
  const t = open("instadmc", token), app = t && (await read())[t.id];
  if (!app) return null;
  // "Last used" only needs to be roughly right.
  if (!app.lastUsed || Date.now() - Date.parse(app.lastUsed) > 300_000) {
    await change((all) => (all[t.id] ? (all[t.id].lastUsed = new Date().toISOString()) : false)).catch((e) => console.error(e.message));
  }
  return { brands: app.brands };
}

// ---------- who may be sent a code ----------
// Anyone can start this, so codes only ever go to Claude itself or to a program on the
// owner's own computer, which is how Claude Code signs in.
const CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
function appAt(redirect) {
  if (CLAUDE.includes(redirect)) return "claude";
  return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?\/callback$/.test(redirect ?? "") ? "code" : null;
}
const mcpAddress = (url) => addressOf(url, "/api/mcp");
const sameAddress = (given, url) => !given || String(given).replace(/\/$/, "") === mcpAddress(url);

function wrong(q, url) {
  if (!appAt(q.redirect_uri) || !q.client_id) return "This link doesn't come from Claude, so nothing was connected.";
  if (q.response_type !== "code" || q.code_challenge_method !== "S256" || !/^[\w-]{43}$/.test(q.code_challenge ?? "")) return "This link is incomplete. Start again in Claude.";
  return sameAddress(q.resource, url) ? null : "This link is for a different address. Start again in Claude.";
}

// ---------- requests ----------
const bad = (error, error_description, status = 400) => json({ error, error_description }, status);

/** The page Claude reads to find out where to sign in. */
export const wwwAuthenticate = (url) => `Bearer resource_metadata="${addressOf(url, "/.well-known/oauth-protected-resource/api/mcp")}"`;

/** Which of these a request is for. Vercel may show the address before or after its rewrite. */
export function oauthRoute(url) {
  const path = url.pathname;
  if (path.startsWith("/.well-known/oauth-protected-resource")) return "resource";
  if (path.startsWith("/.well-known/oauth-authorization-server")) return "server";
  return path.match(/^\/oauth\/(register|token)$/)?.[1] ?? url.searchParams.get("oauth");
}

export async function oauthGet(route, request) {
  const url = new URL(request.url), here = addressOf(url, "");
  if (route === "resource") return json({ resource: mcpAddress(url), authorization_servers: [here], bearer_methods_supported: ["header"], resource_name: "InstaDM" });
  if (route === "server") {
    return json({
      issuer: here, authorization_endpoint: here + "/connect", token_endpoint: here + "/oauth/token", registration_endpoint: here + "/oauth/register",
      response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
    });
  }
  if (route !== "request") return json({ error: "Not found" }, 404);
  // What the /connect page shows.
  const q = Object.fromEntries(url.searchParams), problem = wrong(q, url);
  if (problem) return json({ error: problem }, 400);
  const who = await access(request);
  if (!who) return json({ error: "Not logged in" }, 401);
  return json({ app: appAt(q.redirect_uri), owner: who.owner, brands: who.owner ? who.accounts.map(({ id, brand, color, username }) => ({ id, brand: brand ?? null, color: color ?? 0, username: username ?? null })) : [] });
}

export async function oauthPost(route, request) {
  if (route === "register") return register(request);
  if (route === "token") return token(request);
  if (route === "allow") return allow(request);
  return json({ error: "Not found" }, 404);
}

// Claude introduces itself before each new connection. Nothing needs remembering: a code
// is tied to this ID, and where it may be sent is decided above.
async function register(request) {
  const body = await request.json().catch(() => null), uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => typeof u === "string" && appAt(u))) return bad("invalid_redirect_uri", "Only Claude can connect this way. For other apps, make a key in InstaDM → Claude.");
  return json({
    client_id: "claude-" + crypto.randomUUID(), client_id_issued_at: Math.floor(Date.now() / 1000), client_name: String(body.client_name ?? "Claude").slice(0, 80),
    redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none",
  }, 201);
}

// The owner pressed Allow.
async function allow(request) {
  const who = await access(request);
  if (!who) return json({ error: "Not logged in" }, 401);
  if (!who.owner) return json({ error: "Only the owner can connect Claude" }, 403);
  if (process.env.VERCEL && !store.storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
  const { request: q = {}, brands } = await request.json().catch(() => ({}));
  const problem = wrong(q, new URL(request.url));
  if (problem) return json({ error: problem }, 400);
  if (brands !== null && (!Array.isArray(brands) || !brands.length || !brands.every((id) => who.accounts.some((a) => a.id === id)))) return json({ error: "Choose at least one brand" }, 400);
  const to = new URL(q.redirect_uri);
  to.searchParams.set("code", seal("instadmk", { client: String(q.client_id), to: q.redirect_uri, challenge: q.code_challenge, brands: brands && [...new Set(brands)], once: crypto.randomUUID() }, CODE_SECONDS));
  if (q.state) to.searchParams.set("state", String(q.state));
  return json({ to: to.href });
}

const tokens = (id, turn) => json({ access_token: seal("instadmc", { id }, ACCESS_SECONDS), token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: seal("instadmr", { id, turn }, REFRESH_SECONDS) });

async function token(request) {
  const f = Object.fromEntries(new URLSearchParams(await request.text())), url = new URL(request.url);
  if (!sameAddress(f.resource, url)) return bad("invalid_target", "This server only gives access to " + mcpAddress(url));
  if (f.grant_type === "authorization_code") {
    const c = open("instadmk", f.code);
    const proof = crypto.createHash("sha256").update(String(f.code_verifier ?? "")).digest("base64url");
    if (!c || c.client !== f.client_id || c.to !== f.redirect_uri || c.challenge !== proof) return bad("invalid_grant", "That code is wrong or too old. Connect again.");
    if (!(await store.claimOnce("claudeCode:" + c.once, CODE_SECONDS * 2))) return bad("invalid_grant", "That code was already used. Connect again.");
    const id = crypto.randomUUID(), now = new Date().toISOString();
    await change((all) => {
      const oldest = Object.keys(all).sort((a, b) => (all[a].lastUsed ?? all[a].createdAt).localeCompare(all[b].lastUsed ?? all[b].createdAt));
      for (const old of oldest.slice(0, Math.max(0, oldest.length - MAX_APPS + 1))) delete all[old];
      all[id] = { app: appAt(c.to), brands: c.brands, createdAt: now, lastUsed: null, turn: 1, turnedAt: now };
    });
    return tokens(id, 1);
  }
  if (f.grant_type === "refresh_token") {
    const r = open("instadmr", f.refresh_token);
    // Each refresh token works once. The one before it still works for two minutes, for a
    // lost answer or two Claude windows asking at the same moment.
    const turn = r && (await change((all) => {
      const a = all[r.id];
      if (!a) return false;
      if (r.turn === a.turn) {
        a.turnedAt = new Date().toISOString();
        return (a.turn += 1);
      }
      return r.turn === a.turn - 1 && Date.now() - Date.parse(a.turnedAt) < 120_000 && a.turn;
    }));
    return turn ? tokens(r.id, turn) : bad("invalid_grant", "This connection has ended. Connect again.");
  }
  return bad("unsupported_grant_type", "Use authorization_code or refresh_token");
}
