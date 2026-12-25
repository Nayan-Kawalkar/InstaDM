// Local smoke test: simulates Meta's webhook calls against api/webhook.js
// with the Instagram API mocked out. Run: npm test
import crypto from "node:crypto";

process.env.VERIFY_TOKEN = "test-verify";
process.env.APP_SECRET = "test-secret";
process.env.IG_ACCESS_TOKEN = "test-token";
process.env.IG_USER_ID = "999";

// ---- Mock Instagram API ----
const calls = [];
const followers = new Set(); // user IDs that follow us
let profileApiBroken = false;
let buttonsRejected = false;

globalThis.fetch = async (url, opts = {}) => {
  const body = opts.body ? JSON.parse(opts.body) : undefined;
  calls.push({ url, method: opts.method, body, auth: opts.headers?.Authorization });
  const json = (d, status = 200) => new Response(JSON.stringify(d), { status });

  if (opts.method === "GET") {
    if (profileApiBroken) return json({ error: { message: "boom" } }, 500);
    const id = new URL(url).pathname.split("/").pop();
    if (id === "me") return opts.headers.Authorization.includes("BAD") ? json({ error: { message: "bad token" } }, 400) : json({ id: "app-scoped", user_id: "5551", username: "second" });
    return json({ username: `user${id}`, is_user_follow_business: followers.has(id) });
  }
  if (buttonsRejected && body?.message?.attachment) return json({ error: { message: "no templates" } }, 400);
  return json({ id: "mock" });
};

const { GET, POST } = await import("../api/webhook.js");

let failed = 0;
const sent = () => calls.filter((c) => c.method === "POST");
const reset = () => (calls.length = 0);

const signedPost = (body, secret = "test-secret") => {
  const raw = JSON.stringify(body);
  const sig = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
  return POST(new Request("http://x/api/webhook", { method: "POST", body: raw, headers: { "x-hub-signature-256": sig } }));
};
const comment = (value, secret) => signedPost({ entry: [{ changes: [{ field: "comments", value }] }] }, secret);
const tap = (senderId, payload) =>
  signedPost({ object: "instagram", entry: [{ messaging: [{ sender: { id: senderId }, recipient: { id: "999" }, postback: { payload, title: "x" } }] }] });
const dm = (senderId, text, extra = {}) =>
  signedPost({ object: "instagram", entry: [{ messaging: [{ sender: { id: senderId }, recipient: { id: "999" }, message: { mid: "m", text, ...extra } }] }] });

const quiet = console.log;
console.log = () => {}; // silence bot logs; PASS/FAIL use a saved reference
const out = (...a) => quiet(...a);
const checkQ = (name, ok) => { out(`${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) failed++; };

// ---- 1. Webhook verification ----
let res = await GET(new Request("http://x/api/webhook?hub.mode=subscribe&hub.verify_token=test-verify&hub.challenge=abc"));
checkQ("GET verify returns challenge", res.status === 200 && (await res.text()) === "abc");
res = await GET(new Request("http://x/api/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc"));
checkQ("GET wrong token -> 403", res.status === 403);

// ---- 2. Comment -> opener DM with button + public reply ----
reset();
res = await comment({ id: "c1", text: "Send me the LINK", from: { id: "1", username: "friend" }, media: { id: "m1" } });
let s = sent();
checkQ("keyword comment -> 200", res.status === 200);
checkQ("opener is a private reply with a button", s[0]?.body.recipient.comment_id === "c1" && s[0].body.message.attachment.payload.buttons[0].payload === "GET:link");
checkQ("opener text has {username} filled", s[0]?.body.message.attachment.payload.text.includes("friend"));
checkQ("public reply posted", s[1]?.url.endsWith("/c1/replies"));

// ---- 3. Button tap, NOT following -> follow prompt ----
reset();
await tap("1", "GET:link");
s = sent();
checkQ("non-follower gets follow prompt (button), no resource", s.length === 1 && s[0].body.recipient.id === "1" && s[0].body.message.attachment.payload.buttons[0].title === "I followed ✅");

// ---- 4. Taps "I followed" after following -> resource ----
followers.add("1");
reset();
await tap("1", "GET:link");
s = sent();
checkQ("follower gets the resource", s.length === 1 && s[0].body.message.text.includes("https://example.com"));

// ---- 5. Rule without follow requirement ----
reset();
await tap("2", "GET:price");
s = sent();
checkQ("requireFollow:false sends resource to non-follower", s.length === 1 && s[0].body.message.text.includes("pricing"));

// ---- 6. Typed DM keyword triggers the same flow ----
reset();
await dm("3", "can i get the guide?");
s = sent();
checkQ("typed DM keyword -> follow prompt for non-follower", s.length === 1 && s[0].body.message.attachment);

// ---- 7. Ignored events ----
reset();
await comment({ id: "c2", text: "nice reel", from: { id: "1", username: "friend" }, media: { id: "m1" } });
await comment({ id: "c3", text: "link", from: { id: "999", username: "me" }, media: { id: "m1" } });
await comment({ id: "c4", text: "link", parent_id: "c1", from: { id: "1" }, media: { id: "m1" } });
await dm("999", "link");
await dm("1", "link", { is_echo: true });
await dm("4", "hello there");
checkQ("non-keyword / own / replies / echoes / chit-chat ignored", sent().length === 0);

// ---- 8. Failure handling ----
profileApiBroken = true;
reset();
await tap("5", "GET:link");
checkQ("follow check error -> resource sent (sendResourceIfFollowCheckFails)", sent()[0]?.body.message.text?.includes("https://example.com"));
profileApiBroken = false;

buttonsRejected = true;
reset();
await comment({ id: "c6", text: "link", from: { id: "6", username: "x" }, media: { id: "m1" } });
s = sent();
checkQ("button rejected -> text fallback opener", s[1]?.body.recipient.comment_id === "c6" && s[1].body.message.text.includes('Reply "link"'));
buttonsRejected = false;

reset();
res = await comment({ id: "c5", text: "link", from: { id: "1" } }, "bad-secret");
checkQ("bad signature -> 401, nothing sent", res.status === 401 && sent().length === 0);

process.env.APP_SECRET = "first-secret, second-secret";
res = await comment({ id: "c7", text: "nice", from: { id: "1" } }, "second-secret");
checkQ("comma-separated APP_SECRET: second secret accepted", res.status === 200);
res = await comment({ id: "c8", text: "nice", from: { id: "1" } }, "third-secret");
checkQ("comma-separated APP_SECRET: unknown secret rejected", res.status === 401);

const { graphBase } = await import("../lib/instagram.js");
checkQ("IGAA token -> graph.instagram.com", graphBase("IGAAxyz").startsWith("https://graph.instagram.com/"));
checkQ("EAA token -> graph.facebook.com", graphBase("EAAxyz").startsWith("https://graph.facebook.com/"));

// ---- 9. Dashboard automations: per-reel, all-posts, exclusions ----
process.env.APP_SECRET = "test-secret";
const store = await import("../lib/store.js");
await store.saveAutomations("999", [
  {
    id: "reelA", name: "Reel A", scope: "media", mediaIds: ["m10"],
    trigger: { keywords: ["pdf"] }, opener: { enabled: false }, requireFollow: false,
    delivery: { message: "Your files", style: "buttons", resources: [
      { title: "Figma kit", url: "https://a.example/kit" }, { title: "Guide", url: "https://a.example/guide" } ] },
  },
  {
    id: "allPosts", name: "All", scope: "all", excludeMediaIds: ["m12"],
    trigger: { anyComment: true, keywords: [] }, opener: { enabled: true, text: "Hi {username}", button: "Get it" },
    requireFollow: false, delivery: { message: "General stuff", resources: [] },
  },
]);

reset();
await comment({ id: "c20", text: "send the PDF pls", from: { id: "7", username: "ann" }, media: { id: "m10" } });
s = sent();
const btns = s[0]?.body.message.attachment?.payload.buttons ?? [];
checkQ("reel-specific: resources sent directly as link buttons", s[0]?.body.recipient.comment_id === "c20" && btns.length === 2 && btns[0].type === "web_url" && btns[0].url === "https://a.example/kit");

reset();
await comment({ id: "c21", text: "pdf", from: { id: "7", username: "ann" }, media: { id: "m11" } });
s = sent();
checkQ("other reel: falls through to all-posts automation (opener)", s[0]?.body.message.attachment?.payload.buttons[0].payload === "GET:allPosts" && s[0].body.message.attachment.payload.text === "Hi ann");

reset();
await comment({ id: "c22", text: "anything", from: { id: "7" }, media: { id: "m12" } });
checkQ("excluded reel: nothing sent", sent().length === 0);

reset();
await comment({ id: "c21", text: "pdf", from: { id: "7", username: "ann" }, media: { id: "m11" } });
checkQ("duplicate webhook for same comment ignored", sent().length === 0);

reset();
await tap("7", "GET:allPosts");
checkQ("tap on all-posts opener delivers message", sent()[0]?.body.message.text === "General stuff");

checkQ("posting times start at 9:00 and 19:30", (await store.getSettings("999")).postingTimes.join() === "09:00,19:30");
await store.saveSettings("999", { postingTimes: ["21:15", "08:00", "08:00", "25:00", "x"] });
checkQ("posting times are cleaned and sorted", (await store.getSettings("999")).postingTimes.join() === "08:00,21:15");
await store.saveSettings("999", { postingTimes: [] });
checkQ("an empty list keeps the old posting times", (await store.getSettings("999")).postingTimes.join() === "08:00,21:15");
await store.saveSettings("999", { paused: true });
reset();
await comment({ id: "c23", text: "pdf", from: { id: "7" }, media: { id: "m10" } });
checkQ("paused: nothing sent", sent().length === 0);
await store.saveSettings("999", { paused: false });

const acts = await store.getActivity("999");
checkQ("activity log records deliveries", acts.some((a) => a.type === "delivered" && a.automationId === "reelA" && a.ok));

// ---- 10. Dashboard API is password-protected ----
process.env.DASHBOARD_PASSWORD = "hunter2";
const auth = await import("../api/auth.js");
const data = await import("../api/data.js");
res = await data.GET(new Request("http://x/api/data"));
checkQ("data API without login -> 401", res.status === 401);
res = await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password: "nope" }) }));
checkQ("wrong password -> 401", res.status === 401);
res = await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password: "hunter2" }) }));
const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
checkQ("right password -> session cookie", res.status === 200 && cookie.startsWith("instadm_session="));
const authed = (init = {}) => new Request("http://x/api/data", { ...init, body: init.body && JSON.stringify({ account: "999", ...JSON.parse(init.body) }), headers: { cookie } });
res = await data.GET(authed());
let body = await res.json();
checkQ("data API with login lists automations", res.status === 200 && body.automations.length === 2);
res = await data.POST(authed({ method: "POST", body: JSON.stringify({ action: "saveAutomation", automation: { name: "New one", mediaIds: ["m99"], trigger: { keywords: ["Hi"] } } }) }));
body = await res.json();
checkQ("saveAutomation creates + normalizes", body.automations.length === 3 && body.automations[2].trigger.keywords[0] === "hi");
res = await data.POST(authed({ method: "POST", body: JSON.stringify({ action: "deleteAutomation", id: body.automations[2].id }) }));
checkQ("deleteAutomation removes it", (await res.json()).automations.length === 2);
res = await data.GET(new Request("http://x/api/data", { headers: { cookie: cookie.replace(/.$/, (c) => (c === "0" ? "1" : "0")) } }));
checkQ("tampered cookie -> 401", res.status === 401);

// ---- 11. Several accounts ----
const accountsApi = await import("../api/accounts.js");
const accPost = async (b) => {
  const r = await accountsApi.POST(new Request("http://x/api/accounts", { method: "POST", body: JSON.stringify(b), headers: { cookie } }));
  return { status: r.status, body: await r.json() };
};
const entry = (id, value) => signedPost({ entry: [{ id, changes: [{ field: "comments", value }] }] });
res = await accountsApi.GET(new Request("http://x/api/accounts"));
checkQ("accounts API without login -> 401", res.status === 401);
let acc = await accPost({ action: "add", token: "IGAA-BAD" });
checkQ("bad token is refused", acc.status === 400 && acc.body.error === "bad token");
acc = await accPost({ action: "add", token: "IGAA-second" });
checkQ("add account: ID taken from user_id", acc.body.accounts.some((a) => a.id === "5551" && a.username === "second"));
checkQ("tokens never reach the browser", !JSON.stringify(acc.body).includes("IGAA-second"));
checkQ("token is encrypted in storage", !(await store.getShared("accounts")).includes("IGAA-second"));
checkQ("a new account starts empty; the first keeps its data", (await store.getAutomations("5551")).length === 0 && (await store.getAutomations("999")).length === 2);

res = await data.POST(authed({ method: "POST", body: JSON.stringify({ action: "copyAutomation", id: "reelA", to: ["5551"] }) }));
let copy = (await store.getAutomations("5551"))[0];
checkQ("copy to account: off, no reels, own id", res.status === 200 && copy.name === "Reel A" && !copy.enabled && !copy.mediaIds.length && copy.id !== "reelA");
await store.upsertAutomation("5551", { ...copy, enabled: true, mediaIds: ["m10"], delivery: { message: "From second", resources: [] } });

reset();
await entry("5551", { id: "c30", text: "pdf", from: { id: "8", username: "bob" }, media: { id: "m10" } });
s = sent();
checkQ("event for account 2 uses its own auto-DM, ID and token", s.length === 1 && s[0].body.message.text === "From second" && s[0].url.includes("/5551/messages") && s[0].auth === "Bearer IGAA-second");
reset();
await entry("999", { id: "c31", text: "pdf", from: { id: "8", username: "bob" }, media: { id: "m10" } });
s = sent();
checkQ("event for account 1 still uses account 1", s[0]?.url.includes("/999/messages") && s[0].auth === "Bearer test-token");
reset();
await entry("5551", { id: "c32", text: "pdf", from: { id: "5551" }, media: { id: "m10" } });
checkQ("account 2 ignores its own comments", sent().length === 0);
await entry("777", { id: "c33", text: "pdf", from: { id: "8" }, media: { id: "m10" } });
checkQ("unknown account: nothing sent, and it's reported", sent().length === 0 && (await store.getUnknownAccounts())[0]?.id === "777");
await store.saveSettings("5551", { paused: true });
checkQ("pausing one account leaves the other running", !(await store.getSettings("999")).paused);
await store.saveSettings("5551", { paused: false });
res = await data.POST(authed({ method: "POST", body: JSON.stringify({ account: "nope", action: "clearActivity" }) }));
checkQ("change without a valid account -> 404", res.status === 404);

// ---- 12. Claude Code (MCP) ----
const mcp = await import("../api/mcp.js");
const rpc = async (method, params, key) => {
  const r = await mcp.POST(new Request("http://x/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), headers: key ? { authorization: `Bearer ${key}` } : {} }));
  return { status: r.status, body: await r.json() };
};
checkQ("MCP without any key set up -> 401", (await rpc("tools/list", {}, "x")).status === 401);
const { key } = (await accPost({ action: "createClaudeKey" })).body;
checkQ("MCP wrong key -> 401", (await rpc("tools/list", {}, key + "x")).status === 401 && (await rpc("tools/list")).status === 401);
checkQ("key is stored only as a hash", !(await store.getShared("claudeKey")).includes(key));
// Connecting without a key (OAuth), the way Claude does it.
{
  const crypto = await import("node:crypto"), home = "https://x", CLAUDE = "https://claude.ai/api/mcp/auth_callback", LOCAL = "http://localhost:3118/callback";
  const form = (o) => auth.POST(new Request("http://x/oauth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(o) })).then(async (r) => ({ status: r.status, body: await r.json() }));
  const register = (redirect_uris) => auth.POST(new Request("http://x/api/auth?oauth=register", { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris }) })).then(async (r) => ({ status: r.status, body: await r.json() }));
  const allow = (request, brands = null, c = cookie) => auth.POST(new Request("http://x/api/auth?oauth=allow", { method: "POST", headers: { cookie: c }, body: JSON.stringify({ request, brands }) })).then(async (r) => ({ status: r.status, body: await r.json() }));
  const info = (q, c = cookie) => auth.GET(new Request("http://x/api/auth?oauth=request&" + new URLSearchParams(q), { headers: { cookie: c } })).then(async (r) => ({ status: r.status, body: await r.json() }));

  const refused = await mcp.POST(new Request("http://x/api/mcp", { method: "POST", body: "{}" }));
  const where = refused.headers.get("www-authenticate")?.match(/resource_metadata="(.+)"/)?.[1];
  const resource = await (await auth.GET(new Request(where))).json(), server = await (await auth.GET(new Request(resource.authorization_servers[0] + "/.well-known/oauth-authorization-server"))).json();
  checkQ("Claude can find where to sign in", refused.status === 401 && resource.resource === home + "/api/mcp" && server.issuer === home && server.authorization_endpoint === home + "/connect" && server.code_challenge_methods_supported.join() === "S256");
  const evil = ["https://evil.example/cb", "https://claude.ai.evil.example/api/mcp/auth_callback", "https://claude.ai/api/mcp/auth_callback?x=1", "http://localhost.evil.example/callback", "http://localhost:1@evil.example/callback", "javascript:alert(1)", "http://192.168.1.5/callback"];
  checkQ("only Claude can register", (await register([CLAUDE])).status === 201 && (await register([LOCAL])).status === 201 && (await Promise.all(evil.map((u) => register([CLAUDE, u])))).every((r) => r.status === 400));

  const client_id = (await register([CLAUDE])).body.client_id, code_verifier = "v".repeat(50), code_challenge = crypto.createHash("sha256").update(code_verifier).digest("base64url");
  const q = { client_id, redirect_uri: CLAUDE, response_type: "code", code_challenge, code_challenge_method: "S256", state: "s t&1", resource: home + "/api/mcp" };
  checkQ("the page says who's asking, once logged in", (await info(q, "")).status === 401 && (await info(q)).body.app === "claude" && (await info({ ...q, redirect_uri: LOCAL })).body.app === "code" && (await info(q)).body.brands.length === 2);
  checkQ("codes are only sent to Claude, and only with PKCE", (await Promise.all(evil.map((redirect_uri) => allow({ ...q, redirect_uri })))).every((r) => r.status === 400 && !r.body.to) && (await allow({ ...q, code_challenge_method: "plain" })).status === 400 && (await allow({ ...q, resource: "https://other.example/api/mcp" })).status === 400);
  checkQ("nothing without the owner, and only real brands", (await allow(q, null, "")).status === 401 && (await allow(q, ["nope"])).status === 400 && (await allow(q, [])).status === 400);

  const sent = new URL((await allow(q, ["5551"])).body.to), code = sent.searchParams.get("code"), ask = { grant_type: "authorization_code", code, client_id, redirect_uri: CLAUDE, code_verifier };
  checkQ("Allow goes back to Claude with its state", sent.origin + sent.pathname === CLAUDE && sent.searchParams.get("state") === "s t&1");
  const wrongs = await Promise.all([{ code_verifier: "w".repeat(50) }, { client_id: "other" }, { redirect_uri: LOCAL }, { code: code.slice(0, -2) + "xx" }, { code: "" }].map((x) => form({ ...ask, ...x })));
  checkQ("a stolen or changed code is useless", wrongs.every((r) => r.status === 400 && r.body.error === "invalid_grant"));
  const got = await form(ask), list = async (k) => JSON.parse((await rpc("tools/call", { name: "list_accounts", arguments: {} }, k)).body.result.content[0].text);
  checkQ("a code works once", got.status === 200 && (await form(ask)).status === 400);
  checkQ("Claude sees only the chosen brand", (await list(got.body.access_token)).length === 1 && (await list(got.body.access_token))[0].username === "second");
  checkQ("one kind of token can't pass as another", (await rpc("tools/list", {}, got.body.refresh_token)).status === 401 && (await rpc("tools/list", {}, got.body.refresh_token.replace("instadmr", "instadmc"))).status === 401 && (await form({ grant_type: "refresh_token", refresh_token: got.body.access_token })).status === 400);

  const again = await form({ grant_type: "refresh_token", refresh_token: got.body.refresh_token }), twice = await form({ grant_type: "refresh_token", refresh_token: got.body.refresh_token });
  checkQ("it renews by itself, also when two windows ask at once", again.status === 200 && twice.status === 200 && (await rpc("tools/list", {}, twice.body.access_token)).status === 200);
  await form({ grant_type: "refresh_token", refresh_token: again.body.refresh_token });
  checkQ("an old renewal token stops working", (await form({ grant_type: "refresh_token", refresh_token: got.body.refresh_token })).status === 400);
  const was = Date.now;
  Date.now = () => was() + 3601_000;
  checkQ("access ends after an hour unless renewed", (await rpc("tools/list", {}, again.body.access_token)).status === 401);
  Date.now = was;

  const all = await form({ ...ask, code: new URL((await allow(q)).body.to).searchParams.get("code") });
  let page = (await accPost({ action: "saveBrand", id: "5551", name: "second" })).body;
  checkQ("the page lists connections, with no secrets", page.claudeApps.length === 2 && page.claudeApps.some((a) => a.brands === null) && (await list(all.body.access_token)).length === 2 && !JSON.stringify(page).includes("instadmr") && !(await store.getShared("claudeApps")).includes("instadm"));
  page = (await accPost({ action: "disconnectClaude", id: page.claudeApps.find((a) => a.brands).id })).body;
  checkQ("disconnecting ends one at once, and its renewal", page.claudeApps.length === 1 && (await rpc("tools/list", {}, twice.body.access_token)).status === 401 && (await form({ grant_type: "refresh_token", refresh_token: twice.body.refresh_token })).status === 400 && (await rpc("tools/list", {}, all.body.access_token)).status === 200);
  const pass = process.env.DASHBOARD_PASSWORD;
  process.env.DASHBOARD_PASSWORD = "changed";
  checkQ("a new dashboard password ends them all", (await rpc("tools/list", {}, all.body.access_token)).status === 401);
  process.env.DASHBOARD_PASSWORD = pass;
  await accPost({ action: "disconnectClaude", id: page.claudeApps[0].id });
}
const init = await rpc("initialize", { protocolVersion: "2025-06-18" }, key);
checkQ("MCP initialize", init.body.result?.serverInfo.name === "instadm" && init.body.result.protocolVersion === "2025-06-18");
const tool = async (name, args) => {
  const r = (await rpc("tools/call", { name, arguments: args }, key)).body.result;
  return { err: r.isError, text: r.content[0].text, data: r.isError ? null : JSON.parse(r.content[0].text) };
};
let t = await tool("list_accounts", {});
checkQ("Claude sees every account, no tokens", t.data.length === 2 && !t.text.includes("IGAA") && !t.text.includes("test-token"));
checkQ("Claude must say which account", (await tool("list_auto_dms", {})).err && (await tool("list_auto_dms", { account: "stranger" })).err);
t = await tool("save_auto_dm", { account: "@second", name: "Kit", reels: ["m50"], keywords: ["KIT"], links: [{ title: "Get it", url: "https://a.example/k" }] });
const kit = t.data?.saved;
checkQ("Claude creates an auto-DM", kit?.keywords[0] === "kit" && kit.flow === "tap_to_get" && (await store.getAutomations("5551")).length === 2);
t = await tool("save_auto_dm", { account: "second", id: kit.id, message: "New text" });
checkQ("Claude edits one field, the rest stays", t.data.saved.message === "New text" && t.data.saved.links.length === 1 && t.data.saved.reels[0] === "m50");
checkQ("bad link / long button / unknown field refused", (await tool("save_auto_dm", { account: "second", id: kit.id, links: [{ url: "javascript:alert(1)" }] })).err && (await tool("save_auto_dm", { account: "second", id: kit.id, opening_button: "x".repeat(21) })).err && (await tool("save_auto_dm", { account: "second", id: kit.id, nope: 1 })).err);
reset();
t = await tool("reply_to_comment", { account: "second", comment_id: "c30", text: "Thanks!" });
checkQ("Claude replies to a comment as the right account", t.data?.replied && sent()[0].url.endsWith("/c30/replies") && sent()[0].auth === "Bearer IGAA-second");
checkQ("IDs can't change the API path", (await tool("reply_to_comment", { account: "second", comment_id: "../me", text: "x" })).err);
checkQ("Claude's actions are in the activity log", (await store.getActivity("5551")).some((a) => a.type === "claude_reply"));
await accPost({ action: "revokeClaudeKey" });
checkQ("revoked key -> 401", (await rpc("tools/list", {}, key)).status === 401);

// ---- 12a. Brands: an Instagram and YouTube pair with its own login and Claude key ----
{
  let r = await accPost({ action: "saveBrand", name: "  Bakery   Tips ", color: 2 });
  const cake = r.body.saved, card = (list, id) => list.find((a) => a.id === id);
  checkQ("a brand can start with just a name", r.status === 200 && card(r.body.accounts, cake).brand === "Bakery Tips" && card(r.body.accounts, cake).color === 2 && !card(r.body.accounts, cake).instagram);
  checkQ("two brands can't share a name", (await accPost({ action: "saveBrand", name: "bakery tips" })).status === 400 && (await accPost({ action: "saveBrand", name: "@Second" })).status === 400 && (await accPost({ action: "saveBrand", name: " " })).status === 400);
  r = await accPost({ action: "saveBrand", id: "5551", name: "Gym", color: 1 });
  checkQ("an existing account keeps its ID when it's named", card(r.body.accounts, "5551").brand === "Gym" && card(r.body.accounts, "5551").username === "second");
  checkQ("one Instagram account can't be in two brands", (await accPost({ action: "add", brand: cake, token: "IGAA-second" })).status === 409);
  checkQ("a brand can't swap to another Instagram account", (await accPost({ action: "add", brand: "999", token: "IGAA-second" })).status === 403);

  // Give the new brand an Instagram account of its own.
  const usual = globalThis.fetch;
  globalThis.fetch = async (url, o = {}) => (o.headers?.Authorization === "Bearer IGAA-cake" && url.includes("/me?") ? new Response(JSON.stringify({ user_id: "77001", username: "cakes" })) : usual(url, o));
  r = await accPost({ action: "add", brand: cake, token: "IGAA-cake" });
  checkQ("Instagram connects to the brand it was meant for", r.status === 200 && r.body.added.id === cake && r.body.accounts.length === 3 && card(r.body.accounts, cake).username === "cakes");
  const { getAccounts, accountForEntry } = await import("../lib/accounts.js");
  const all = await getAccounts();
  checkQ("Instagram's events reach the right brand", accountForEntry(all, "77001").id === cake && accountForEntry(all, "5551").id === "5551" && accountForEntry(all, "1") === null);
  reset();
  await (await import("../lib/instagram.js")).sendMessage(all.find((a) => a.id === cake), { id: "9" }, { text: "hi" });
  checkQ("messages go out from the brand's own Instagram", sent()[0].url.includes("/77001/messages") && sent()[0].auth === "Bearer IGAA-cake");

  // One Claude per brand.
  const all3 = (await accPost({ action: "createClaudeKey" })).body.key;
  const mine = (await accPost({ action: "createClaudeKey", id: cake })).body.key;
  const as = async (k, name, args = {}) => (await rpc("tools/call", { name, arguments: args }, k)).body.result;
  const seen = JSON.parse((await as(mine, "list_accounts")).content[0].text);
  checkQ("a brand's Claude sees only that brand", seen.length === 1 && seen[0].brand === "Bakery Tips" && JSON.parse((await as(all3, "list_accounts")).content[0].text).length === 3);
  const tries = await Promise.all(["5551", "Gym", "second", "999"].map((account) => as(mine, "pause_account", { account, paused: true })));
  checkQ("and can't touch another one", tries.every((t) => t.isError && t.content[0].text.endsWith("Connected: Bakery Tips")) && !(await store.getSettings("5551")).paused && !(await store.getSettings("999")).paused);
  const own = await as(mine, "save_auto_dm", { account: "Bakery Tips", name: "Recipe", reels: "all", keywords: ["cake"], links: [{ title: "Get it", url: "https://a.example/c" }] });
  checkQ("nor copy into another one", (await as(mine, "copy_auto_dm", { account: cake, id: JSON.parse(own.content[0].text).saved.id, to: ["Gym"] })).isError);
  checkQ("a brand's key can't pass as another's", (await rpc("tools/list", {}, mine.replace(cake, "5551"))).status === 401);
  await accPost({ action: "revokeClaudeKey", id: cake });
  checkQ("turning off one brand's Claude leaves the other key on", (await rpc("tools/list", {}, mine)).status === 401 && (await rpc("tools/list", {}, all3)).status === 200);

  const again = (await accPost({ action: "createClaudeKey", id: cake })).body.key;
  r = await accPost({ action: "remove", id: cake });
  checkQ("removing a brand ends its Claude key", r.body.accounts.length === 2 && (await rpc("tools/list", {}, again)).status === 401);
  r = await accPost({ action: "add", token: "IGAA-cake" });
  checkQ("adding its Instagram again brings the brand back", r.body.added.id === cake && card(r.body.accounts, cake).brand === "Bakery Tips" && (await store.getAutomations(cake)).length === 1);
  await accPost({ action: "remove", id: cake });
  await accPost({ action: "revokeClaudeKey" });
  globalThis.fetch = usual;
}

// ---- 12b. A login for one account opens only that account ----
const logInAs = async (password) => {
  const r = await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password }) }));
  return r.status === 200 ? r.headers.get("set-cookie").split(";")[0] : null;
};
const asked = async (api, method, path, c, body) => {
  const r = await api[method](new Request("http://x/api/" + path, { method, headers: { cookie: c }, body: body && JSON.stringify(body) }));
  return { status: r.status, text: await r.clone().text(), body: await r.json() };
};
const mediaApi = await import("../api/media.js");
{ // ---- post numbers, with and without the insights permission ----
  const { getMedia } = await import("../lib/instagram.js");
  const usual = globalThis.fetch, reply = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  let refuse = null, asks = 0;
  const views = { data: [{ name: "views", values: [{ value: 70 }] }, { name: "saved", values: [{ value: 4 }] }] };
  globalThis.fetch = async (url) => {
    asks++;
    if (url.includes("/insights?")) return url.includes("/old/") ? reply({ error: { code: 100 } }, 400) : reply(views);
    const all = new URL(url).searchParams.get("fields").includes("insights");
    if (all && refuse) return reply({ error: { code: refuse, message: "no" } }, 400);
    return reply({ data: [{ id: "new", like_count: 5, ...(all ? { insights: views } : {}) }, { id: "old" }] });
  };
  const get = async (code) => { refuse = code; asks = 0; return getMedia({ id: "999", token: "IGAA" }); };
  const full = await get(null), none = await get(10), mixed = await get(100), dead = await get(190);
  const deadAsks = asks;
  checkQ("posts come with views, saves and likes", full.insights && full.items[0].views === 70 && full.items[0].saves === 4 && full.items[0].likes === 5 && full.items[1].views === null);
  checkQ("no insights permission: posts still load", none.ok && none.insights === false && none.items.length === 2);
  checkQ("one post without insights doesn't hide the others", mixed.insights && mixed.items[0].views === 70 && mixed.items[1].views === null);
  checkQ("an expired token is reported, once", !dead.ok && dead.error === "no" && deadAsks === 1);
  globalThis.fetch = usual;
}
const made = (await accPost({ action: "createLogin", id: "5551" })).body;
const secondCookie = await logInAs(made.password);
checkQ("an account can get its own login", Boolean(secondCookie) && made.accounts.find((a) => a.id === "5551").hasLogin && !made.accounts.find((a) => a.id === "999").hasLogin);
checkQ("its password is stored only as a hash", !(await store.getShared("logins")).includes(made.password));
let own = await asked(data, "GET", "data?account=999", secondCookie);
checkQ("asking for another account's data gives only your own", own.status === 200 && own.body.accountId === "5551" && own.body.owner === false && own.body.accounts.length === 1 && !own.text.includes('"999"'));
const firstBefore = JSON.stringify([await store.getAutomations("999"), await store.getSettings("999"), await store.getActivity("999")]);
const autoId = (await store.getAutomations("999"))[0]?.id;
const blocked = await Promise.all([
  asked(data, "POST", "data", secondCookie, { account: "999", action: "saveSettings", settings: { paused: true } }),
  asked(data, "POST", "data", secondCookie, { account: "999", action: "saveAutomation", automation: { name: "x" } }),
  asked(data, "POST", "data", secondCookie, { account: "999", action: "deleteAutomation", id: autoId }),
  asked(data, "POST", "data", secondCookie, { account: "999", action: "clearActivity" }),
  asked(data, "POST", "data", secondCookie, { account: "5551", action: "copyAutomation", id: kit.id, to: ["999"] }),
  asked(mediaApi, "GET", "media?account=999", secondCookie),
]);
checkQ("it can't change, copy to or browse another account", blocked.every((r) => r.status === 404) && firstBefore === JSON.stringify([await store.getAutomations("999"), await store.getSettings("999"), await store.getActivity("999")]));
own = await asked(data, "POST", "data", secondCookie, { account: "5551", action: "saveSettings", settings: { paused: true } });
checkQ("it controls its own account", own.status === 200 && own.body.settings.paused && !(await store.getSettings("999")).paused);
await store.saveSettings("5551", { paused: false });
own = await asked(accountsApi, "GET", "accounts", secondCookie);
checkQ("the accounts page shows only itself, and no Claude key", own.body.accounts.length === 1 && own.body.accounts[0].id === "5551" && own.body.claude === null && !own.body.unknown.length);
const ownerOnly = await Promise.all(["remove", "saveBrand", "createLogin", "deleteLogin", "createClaudeKey", "revokeClaudeKey", "disconnectClaude"].map((action) => asked(accountsApi, "POST", "accounts", secondCookie, { action, id: "999" })));
checkQ("owner actions are refused", ownerOnly.every((r) => r.status === 403));
own = await asked(accountsApi, "POST", "accounts", secondCookie, { action: "add", token: "IGAA-second", id: "999" });
checkQ("it can only update its own token", own.status === 200 && own.body.added.id === "5551");
const ownFirst = (await accPost({ action: "createLogin", id: "999" })).body.password;
own = await asked(accountsApi, "POST", "accounts", await logInAs(ownFirst), { action: "add", token: "IGAA-second" });
checkQ("another account's token is refused", own.status === 403);
await accPost({ action: "deleteLogin", id: "999" });
const forged = secondCookie.replace(".5551.", ".999.");
const asOwner = secondCookie.replace(".5551.", ".");
checkQ("an edited cookie is refused", (await asked(data, "GET", "data", forged)).status === 401 && (await asked(data, "GET", "data", asOwner)).status === 401);
const renewed = (await accPost({ action: "createLogin", id: "5551" })).body.password;
checkQ("a new password ends old sessions", (await asked(data, "GET", "data", secondCookie)).status === 401 && !(await logInAs(made.password)));
const thirdCookie = await logInAs(renewed);
await accPost({ action: "deleteLogin", id: "5551" });
checkQ("turning a login off ends its sessions", Boolean(thirdCookie) && (await asked(data, "GET", "data", thirdCookie)).status === 401 && !(await logInAs(renewed)));
checkQ("the owner still sees every account", (await asked(data, "GET", "data", cookie)).body.accounts.length === 2);
await accPost({ action: "createLogin", id: "5551" });
acc = await accPost({ action: "remove", id: "5551" });
checkQ("removing an account removes its login", (await store.getShared("logins")) === "{}");
checkQ("removed account is gone, its auto-DMs are kept", acc.body.accounts.length === 1 && (await store.getAutomations("5551")).length === 2);

// ---- 13. Daily counts ----
const today = store.dayOf();
const daily = await store.getDaily("5551");
const total = await store.getStats("5551");
const sumOf = (o, f) => Object.values(o).reduce((n, x) => n + (x[f] ?? 0), 0);
checkQ("daily counts add up to the totals, on today's date", Object.keys(daily).join() === today && sumOf(daily[today], "delivered") === sumOf(total, "delivered") && sumOf(total, "delivered") > 0);
await store.logActivity("888", { type: "opener", ok: true, automationId: "z", t: "2020-01-01T00:00:00.000Z" });
await store.logActivity("888", { type: "opener", ok: true, automationId: "z", t: new Date(Date.now() - 3 * 86400_000).toISOString() });
const old = await store.getDaily("888", 30);
checkQ("older days come from the activity log, within the range", Object.keys(old).length === 1 && Object.values(old)[0].z.comments === 1);

// ---- 14. The real database: commands asked for together share one request, in order ----
{
  const was = globalThis.fetch, sent = [], kept = new Map();
  Object.assign(process.env, { KV_REST_API_URL: "https://db.test/", KV_REST_API_TOKEN: "t" });
  const run = ([name, key, value]) => (name === "SET" ? (kept.set(key, value), { result: "OK" }) : name === "GET" ? { result: kept.get(key) ?? null } : { error: "ERR unknown command" });
  globalThis.fetch = async (url, { body }) => {
    const asked = JSON.parse(body), many = String(url).endsWith("/pipeline");
    sent.push({ url: String(url), asked });
    return Response.json(many ? asked.map(run) : run(asked));
  };
  const both = await Promise.all([store.setShared("batch", "one"), store.getShared("batch"), store.getShared("nothing")]);
  checkQ("commands asked for together share one request, in order", sent.length === 1 && sent[0].url === "https://db.test/pipeline" && both[1] === "one" && both[2] === null);
  checkQ("a command on its own is sent on its own", (await store.getShared("batch")) === "one" && sent[1].url === "https://db.test" && sent[1].asked[0] === "GET");
  const mixed = await Promise.allSettled([store.getShared("batch"), store.deleteShared("batch")]);
  checkQ("one refused command doesn't spoil the others", mixed[0].value === "one" && /DEL failed: ERR/.test(mixed[1].reason?.message));
  globalThis.fetch = was;
  delete process.env.KV_REST_API_URL;
  delete process.env.KV_REST_API_TOKEN;
}

console.log = quiet;
console.log(failed ? `\n${failed} failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
