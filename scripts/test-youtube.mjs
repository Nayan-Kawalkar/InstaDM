// Offline test of YouTube sign-in and uploads, with Google mocked: `npm test`
Object.assign(process.env, { VERIFY_TOKEN: "v", APP_SECRET: "s", DASHBOARD_PASSWORD: "hunter2", IG_USER_ID: "999", IG_ACCESS_TOKEN: "IGAA-one", GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret" });
for (const k of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "VERCEL"]) delete process.env[k];

const { ADDRESS, b2, fakeB2, HOST, putFile } = await import("./fake-b2.mjs");
let clock = Date.parse("2030-01-01T10:00:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };
const MIN = 60_000, realTimeout = globalThis.setTimeout;
let timers = [];
globalThis.setTimeout = (fn, ms = 0) => { timers.push({ at: clock + ms, fn }); return { unref() {} }; };
const settle = async () => { for (let i = 0; i < 80; i++) await new Promise((r) => realTimeout(r, 0)); };
const advanceTo = async (t) => {
  for (let i = 0; i < 60; i++) {
    const due = timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    timers.splice(timers.indexOf(due), 1); clock = Math.max(clock, due.at); due.fn(); await settle();
  }
  clock = Math.max(clock, t);
};

// ---- a pretend Google and file storage ----
const FILE = Buffer.alloc(40 * 1024 * 1024 + 123, 5); // three pieces
let g;
const reset = () => (g = { sessions: [], videos: [], deleted: 0, revoked: 0, igPublished: 0, scope: "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly", channel: "UC1", refresh: null, start: null, put: null, slow: 0 });
reset();
const J = (d, s = 200, headers = {}) => new Response(JSON.stringify(d), { status: s, headers });
const yerr = (reason, s) => J({ error: { message: reason, errors: [{ reason }] } }, s);
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url.url ?? url), h = new Headers(o.headers);
  if (u.host === "oauth2.googleapis.com") {
    const b = new URLSearchParams(String(o.body));
    if (u.pathname === "/revoke") { g.revoked++; return J({}); }
    if (b.get("client_secret") !== "csecret") return J({ error: "invalid_client" }, 401);
    if (b.get("grant_type") === "authorization_code") return b.get("code") === "badsecret" ? J({ error: "invalid_client" }, 401) : b.get("code") === "good" ? J({ access_token: "at", refresh_token: "secret-refresh-" + g.channel, scope: g.scope }) : J({ error: "invalid_grant" }, 400);
    return g.refresh?.() ?? J({ access_token: "at-" + b.get("refresh_token") });
  }
  if (u.pathname === "/youtube/v3/channels" && u.searchParams.get("part").includes("statistics")) return J({ items: [{ id: "UC1", snippet: { title: "Chan UC1" }, statistics: { subscriberCount: "120", viewCount: "9000", videoCount: "3" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
  if (u.pathname === "/youtube/v3/playlistItems") return g.noVideos ? yerr("playlistNotFound", 404) : J({ items: ["a", "b", "c"].map((videoId) => ({ contentDetails: { videoId } })), nextPageToken: "more" });
  if (u.pathname === "/youtube/v3/videos") return J({ items: [
    { id: "a", snippet: { title: "Public one", publishedAt: "2029-12-01T00:00:00Z" }, status: { privacyStatus: "public" }, statistics: { viewCount: "500", likeCount: "20", commentCount: "3" }, contentDetails: { duration: "PT1H2M3S" } },
    { id: "b", snippet: { title: "Later", publishedAt: "2029-12-01T00:00:00Z" }, status: { privacyStatus: "private", publishAt: "2030-02-01T00:00:00Z" }, statistics: { viewCount: "0" }, contentDetails: { duration: "PT45S" } },
    { id: "c", snippet: { title: "Bad", publishedAt: "2029-12-01T00:00:00Z" }, status: { privacyStatus: "private", uploadStatus: "rejected" } }] });
  if (u.pathname === "/youtube/v3/channels") return J({ items: g.channel ? [{ id: g.channel, snippet: { title: "Chan " + g.channel, thumbnails: {} } }] : [] });
  if (u.pathname === "/upload/youtube/v3/videos") {
    const no = g.start?.(); if (no) return no;
    const s = { meta: JSON.parse(o.body), got: 0, size: Number(h.get("x-upload-content-length")), auth: h.get("authorization"), at: clock };
    g.sessions.push(s); return new Response("{}", { headers: { location: "https://www.googleapis.com/upload/session/" + (g.sessions.length - 1) } });
  }
  if (u.pathname.startsWith("/upload/session/")) {
    const s = g.sessions[u.pathname.split("/").pop()];
    const range = h.get("content-range"), m = range.match(/bytes (\d+)-(\d+)\/(\d+)/);
    if (s.gone) return new Response("", { status: 404 });
    if (m) {
      clock += g.slow;
      if (Number(m[1]) !== s.got) throw new Error("gap in the upload");
      s.got = Number(m[2]) + 1; s.pieces = (s.pieces ?? 0) + 1;
      if (o.body.length !== s.got - Number(m[1])) throw new Error("wrong length");
    }
    const done = s.got === s.size;
    if (done && !s.video) { s.video = { id: "vid" + (g.videos.length + 1) }; g.videos.push(s); }
    const no = m && g.put?.(s); if (no) return no;
    return done ? J(s.video) : new Response(null, { status: 308, headers: s.got ? { range: `bytes=0-${s.got - 1}` } : {} });
  }
  if (u.host === HOST) {
    if (b2.refuse) return new Response("", { status: 403 });
    // Every video is there, however often a test deletes it.
    const key = u.searchParams.get("prefix") ?? u.pathname.split("/").slice(2).join("/"), was = b2.deleted.length;
    if (key.endsWith(".mp4") && u.searchParams.get("x-id") !== "DeleteObject" && !b2.files.has(key)) putFile(key, FILE, "video/mp4");
    const r = await fakeB2(url, o);
    g.deleted += b2.deleted.length - was;
    return r;
  }
  if (u.pathname.endsWith("/media")) g.igFile = String(o.body);
  if (u.pathname.endsWith("/media_publish")) { g.igPublished++; return J({ id: "ig1" }); }
  return J({ id: "c1", status_code: "FINISHED", permalink: "https://www.instagram.com/p/x" });
};

const store = await import("../lib/store.js"), posts = await import("../lib/posts.js"), yt = await import("../lib/youtube.js");
const { saveAccount, getAccounts } = await import("../lib/accounts.js"), { createLogin } = await import("../lib/logins.js");
const auth = await import("../api/auth.js"), api = await import("../api/youtube.js"), sched = await import("../api/schedule.js"), accs = await import("../api/accounts.js");
await saveAccount({ id: "5551", token: "IGAA-two", username: "second" });
const A = (await getAccounts()).find((a) => a.id === "999");
let bad = 0; const say = console.log; console.error = () => {};
const check = (name, ok) => { if (!ok) bad++; say(`${ok ? "PASS" : "FAIL"}  ${name}`); };
const login = async (password) => (await auth.POST(new Request("http://localhost/api/auth", { method: "POST", body: JSON.stringify({ password }) }))).headers.get("set-cookie").split(";")[0];
const owner = await login("hunter2"), second = await login(await createLogin("5551"));

// ---- sign-in ----
const start = (acct, cookie) => api.GET(new Request("https://app.test/api/youtube?account=" + acct, { headers: { cookie } }));
const back = async (s, code = "good", over = {}) => {
  const state = over.state ?? new URL(s.headers.get("location")).searchParams.get("state");
  const r = await api.GET(new Request(`https://app.test/api/youtube?state=${state}${code ? "&code=" + code : "&error=access_denied"}`, { headers: { cookie: over.cookie ?? s.headers.get("set-cookie").split(";")[0] } }));
  return r.headers.get("location");
};
check("starting needs a login, and only for your own account", (await start("999", "")).status === 401 && (await start("999", second)).status === 404);
let s = await start("999", owner);
const gUrl = new URL(s.headers.get("location"));
check("Google is asked for the right things", s.status === 302 && gUrl.host === "accounts.google.com" && gUrl.searchParams.get("redirect_uri") === "https://app.test/api/youtube" && gUrl.searchParams.get("access_type") === "offline" && !gUrl.href.includes("csecret"));
const other = await start("5551", second);
check("a sign-in link made by someone else doesn't work in your browser", (await back(s, "good", { cookie: "" })).includes("expired") && (await back(s, "good", { cookie: other.headers.get("set-cookie").split(";")[0] })).includes("expired") && (await back(s, "good", { cookie: s.headers.get("set-cookie").split(";")[0].replace(".999.", ".5551.") })).includes("expired") && !(await yt.getChannel("999")));
check("cancelled or refused sign-ins are explained", (await back(s, "")).includes("cancelled") && (await back(s, "bad")).includes("failed"));
check("a wrong client secret is named as the reason", (await back(s, "badsecret")).includes("youtube=secret#") && !(await yt.getChannel("999")));
g.scope = "https://www.googleapis.com/auth/youtube.readonly"; const noScope = await back(s); reset(); g.channel = null; const noChannel = await back(s); reset();
check("missing permission or no channel is explained", noScope.includes("permission") && noChannel.includes("nochannel") && !(await yt.getChannel("999")));
check("connected", (await back(s)).endsWith("youtube=connected#accounts") && (await yt.getChannel("999")).title === "Chan UC1" && !(await yt.getChannel("5551")));
const seen = await (await sched.GET(new Request("http://localhost/api/schedule?account=999", { headers: { cookie: owner } }))).text() + await (await accs.GET(new Request("http://localhost/api/accounts", { headers: { cookie: owner } }))).text();
check("the token is encrypted and never sent to the browser", !seen.includes("secret-refresh") && !(await store.getShared("youtube:999")).includes("secret-refresh") && seen.includes("Chan UC1"));
clock += 11 * MIN; check("an old sign-in link stops working", (await back(s)).includes("expired"));

// ---- scheduling ----
const file = [{ url: ADDRESS + "posts/999/video-abc.mp4", type: "video" }];
const inMin = (m) => new Date(clock + m * MIN).toISOString();
const video = (o = {}) => ({ platform: "youtube", files: file, title: "My video", caption: "About it", at: inMin(120), ...o });
const errors = [video({ title: "" }), video({ title: "x".repeat(101) }), video({ title: "a <b>" }), video({ files: [...file, ...file] }), video({ files: [{ url: file[0].url, type: "image" }] }), video({ caption: "é".repeat(5001) })].map((p) => posts.checkPost(p).error);
check("bad YouTube posts are refused", errors.every(Boolean) && !posts.checkPost(video({ caption: "म".repeat(5000) })).error);
check("only files from this account's own folder are read", /upload the video/.test((await posts.savePost(A, video({ files: [{ url: "https://example.com/v.mp4", type: "video" }] }))).error) && /upload the video/.test((await posts.savePost(A, video({ files: [{ url: file[0].url.replace("999", "5551"), type: "video" }] }))).error));
const B = (await getAccounts()).find((a) => a.id === "5551");
check("needs a connected channel", /Connect a YouTube/.test((await posts.savePost(B, video({ files: [{ url: file[0].url.replace("999", "5551"), type: "video" }] }))).error));

reset(); let r = await posts.savePost(A, video({ madeForKids: false, aiContent: true })); const due = Date.parse(r.post.at);
await posts.tick(); await advanceTo(clock + MIN);
check("nothing is uploaded hours ahead", !g.sessions.length);
clock = due - 50 * MIN; await posts.tick(); await advanceTo(due - 29 * MIN);
let v = g.videos[0], p = await store.getPost("999", r.post.id);
check("uploaded half an hour early, in pieces, complete", g.videos.length === 1 && v.pieces === 3 && v.got === FILE.length && Math.abs(v.at - (due - 30 * MIN)) < 2000);
check("private until YouTube publishes it at the exact time", v.meta.status.privacyStatus === "private" && Date.parse(v.meta.status.publishAt) === due && v.meta.snippet.title === "My video" && v.meta.snippet.description === "About it" && v.meta.status.containsSyntheticMedia === true && v.meta.status.selfDeclaredMadeForKids === false && v.auth === "Bearer at-secret-refresh-UC1");
check("shown as waiting, with its link, and the file is kept for now", p.status === "published" && Date.parse(p.publishedAt) === due && p.permalink === "https://youtu.be/vid1" && g.deleted === 0);
await posts.tick(); await posts.processPost({ acctId: "999", id: p.id }); await advanceTo(clock + 40 * MIN);
check("never uploaded again", g.sessions.length === 1);

reset(); r = await posts.savePost(A, video({ at: inMin(10) })); await advanceTo(clock + 3 * MIN);
check("due soon: uploads now, public at its time", g.videos.length === 1 && g.videos[0].meta.status.publishAt);
reset(); r = await posts.savePost(A, video({ draft: true })); await posts.publishNow(A, r.post.id); await advanceTo(clock + MIN);
check("post now goes public straight away", g.videos[0]?.meta.status.privacyStatus === "public" && !g.videos[0].meta.status.publishAt);

// ---- things going wrong ----
reset(); g.slow = 80_000; r = await posts.savePost(A, video({ at: inMin(20) })); await advanceTo(clock + 9 * MIN);
check("a slow upload carries on in the next run", g.sessions.length === 1 && g.videos.length === 1 && (await store.getPost("999", r.post.id)).status === "published");
reset(); let lost = true; g.put = (x) => { if (x.video && lost) { lost = false; throw new TypeError("connection lost"); } };
r = await posts.savePost(A, video({ at: inMin(20) })); await advanceTo(clock + 10 * MIN);
check("the last answer got lost: not uploaded twice", g.sessions.length === 1 && g.videos.length === 1 && (await store.getPost("999", r.post.id)).permalink.endsWith("vid1"));
reset(); let once = true; g.put = (x) => { if (once) { once = false; return new Response("", { status: 503 }); } };
r = await posts.savePost(A, video({ at: inMin(20) })); await advanceTo(clock + 10 * MIN);
check("a YouTube hiccup is retried from where it stopped", g.sessions.length === 1 && g.videos.length === 1);
reset(); g.start = () => yerr("uploadLimitExceeded", 400); r = await posts.savePost(A, video({ at: inMin(20) })); await advanceTo(clock + 10 * MIN); p = await store.getPost("999", r.post.id);
check("YouTube says no: fails once with the reason", p.status === "failed" && /daily upload limit/.test(p.error) && (await store.getActivity("999"))[0].type === "youtube");
reset(); g.refresh = () => J({ error: "invalid_grant" }, 400); r = await posts.savePost(A, video({ at: inMin(20) })); await advanceTo(clock + 10 * MIN); p = await store.getPost("999", r.post.id);
check("access ended: asks to reconnect", p.status === "failed" && /Connect the channel again/.test(p.error));
g.refresh = null; await posts.publishNow(A, p.id); await advanceTo(clock + 2 * MIN);
check("try again works after reconnecting", (await store.getPost("999", p.id)).status === "published");

// ---- both at once ----
reset();
const ask = (b, cookie = owner) => sched.POST(new Request("http://localhost/api/schedule", { method: "POST", headers: { cookie }, body: JSON.stringify(b) }));
const n = (await store.getPosts("999")).length, both = { at: inMin(60), files: [{ url: file[0].url.replace("abc", "both"), type: "video" }] }, pair = [{ ...video(both), platform: "instagram" }, video(both)];
const half = await ask({ account: "999", action: "save", posts: [pair[0], { ...pair[1], title: "" }] });
check("both or neither: one mistake saves nothing", half.status === 400 && (await store.getPosts("999")).length === n);
const okBoth = await (await ask({ account: "999", action: "save", posts: pair })).json();
clock += 31 * MIN; await posts.tick(); await advanceTo(clock + 5 * MIN);
check("YouTube first, and the file is kept for Instagram", okBoth.posts.length === n + 2 && !("session" in okBoth.posts[0]) && g.videos.length === 1 && !g.igPublished && g.deleted === 0);
await posts.tick(); await advanceTo(clock + 30 * MIN);
check("then Instagram, and the file is still kept", g.igPublished === 1 && g.deleted === 0);
{
  const mine = async () => (await store.getPosts("999")).filter((x) => x.group && x.files[0].url.includes("both")), wentUp = Math.max(...(await mine()).map((x) => Date.parse(x.publishedAt)));
  const gone = () => b2.deleted.filter((k) => k.includes("both")).length;
  await posts.tick(wentUp + 24 * 60 * MIN - MIN);
  check("posted files are kept for 24 hours", gone() === 0 && (await mine()).length === 2);
  b2.refuse = true; await posts.tick(wentUp + 24 * 60 * MIN);
  check("if storage refuses, it's tried again later", gone() === 0 && !(await mine()).every((x) => x.filesGone)); b2.refuse = false;
  await posts.tick(wentUp + 24 * 60 * MIN + MIN);
  const once = gone(); // this pretend storage brings a file back, so each half deletes it
  check("then they're deleted, and the post stays in the list", once > 0 && (await mine()).length === 2 && (await mine()).every((x) => x.filesGone && x.status === "published"), [once, await mine()]);
  await posts.tick(wentUp + 25 * 60 * MIN);
  check("and not deleted again", gone() === once);
}
check("Instagram gets a temporary link to the private file", /X-Amz-Signature/.test(decodeURIComponent(g.igFile)) && /X-Amz-Expires=21600/.test(decodeURIComponent(g.igFile)), g.igFile);

const halves = async () => { const l = await store.getPosts("999"), group = l[l.length - 1] && l.find((x) => x.group === gid) && gid; return l.filter((x) => x.group === group && group); };
const gid = okBoth.posts.find((x) => x.group)?.group;
check("both halves are linked", (await halves()).length === 2 && new Set((await halves()).map((x) => x.platform)).size === 2);

// ---- editing one post on both ----
reset(); const vid = (o) => ({ at: inMin(300), files: [{ url: file[0].url.replace("abc", "edit"), type: "video" }], ...o });
const save = async (b) => { const r = await ask({ account: "999", action: "save", ...b }); return { status: r.status, posts: (await r.json()).posts?.filter((x) => x.files[0]?.url.includes("edit") && x.status !== "published") }; };
let two = (await save({ posts: [{ ...video(vid()), platform: "instagram" }, video(vid())] })).posts;
const ig2 = two.find((x) => x.platform === "instagram"), yt2 = two.find((x) => x.platform === "youtube");
check("two of the same platform are refused", (await save({ posts: [video(vid()), video(vid())] })).status === 400);
two = (await save({ posts: [{ ...ig2, caption: "New" }, { ...yt2, caption: "New", title: "New title" }] })).posts;
check("editing changes both and keeps them linked", two.length === 2 && two.every((x) => x.caption === "New" && x.group === ig2.group));
two = (await save({ posts: [{ ...ig2, caption: "Only here" }], remove: [yt2.id] })).posts;
check("unticking YouTube removes that half and keeps the file", two.length === 1 && two[0].platform === "instagram" && g.deleted === 0);
two = (await save({ posts: [two[0], video(vid({ group: two[0].group }))] })).posts;
check("ticking it again links a new half", two.length === 2 && new Set(two.map((x) => x.group)).size === 1);
await ask({ account: "999", action: "publishNow", ids: two.map((x) => x.id) }); await advanceTo(clock + 3 * MIN);
check("post now sends both", g.igPublished === 1 && g.videos.length === 1 && g.deleted === 0);
const apart = vid({ files: [{ url: file[0].url.replace("abc", "edit2"), type: "video" }] });
two = (await save({ posts: [{ ...video(apart), platform: "instagram" }, video(apart)] })).posts; await ask({ account: "999", action: "delete", ids: two.map((x) => x.id) });
check("delete removes both, and the file", (await store.getPosts("999")).every((x) => !two.some((y) => y.id === x.id)) && g.deleted === 1);

// ---- the YouTube page ----
const mediaApi = await import("../api/media.js"), vids = (acct, cookie) => mediaApi.GET(new Request("http://localhost/api/media?platform=youtube&account=" + acct, { headers: { cookie } }));
let list = await (await vids("999", owner)).json();
check("videos come with their numbers and state", list.channel.subscribers === 120 && list.after === "more" && list.items.map((x) => x.state).join() === "public,scheduled,refused" && list.items[0].views === 500 && list.items[0].seconds === 3723 && list.items[1].likes === null && list.items[1].timestamp.startsWith("2030-02"));
g.noVideos = true; const none = await (await vids("999", owner)).json(); g.noVideos = false;
g.refresh = () => J({ error: "invalid_grant" }, 400); const ended = await vids("999", owner); g.refresh = null;
check("no videos, no channel and lost access are handled", none.items.length === 0 && (await (await vids("5551", second)).json()).channel === null && ended.status === 502 && /Connect the channel again/.test((await ended.json()).error));
check("you can't see another account's channel", (await vids("999", second)).status === 404 && (await vids("999", "")).status === 401);

// ---- disconnecting ----
const off = (acct, cookie) => api.POST(new Request("http://localhost/api/youtube", { method: "POST", headers: { cookie }, body: JSON.stringify({ account: acct }) }));
check("only your own channel can be disconnected", (await off("999", second)).status === 404 && (await off("999", "")).status === 401 && (await yt.getChannel("999")));
await back(await start("5551", second)); await off("999", owner);
const kept = g.revoked === 0; await off("5551", second);
check("disconnecting forgets the token and ends Google's permission", kept && g.revoked === 1 && !(await yt.getChannel("999")) && !(await store.getShared("youtube:5551")));

say(bad ? `\n${bad} failed` : "\nAll YouTube checks passed");
process.exit(bad ? 1 : 0);
