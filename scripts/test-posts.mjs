// Offline test of scheduled posts, with Instagram and the storage mocked: `npm test`
process.env.VERIFY_TOKEN = "v"; process.env.APP_SECRET = "s"; process.env.DASHBOARD_PASSWORD = "hunter2";
process.env.IG_USER_ID = "999"; process.env.IG_ACCESS_TOKEN = "IGAA-one";
delete process.env.KV_REST_API_URL; delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.VERCEL;

// ---- a pretend clock, so waiting takes no time ----
let clock = Date.parse("2030-01-01T10:00:00Z");
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [clock])); }
  static now() { return clock; }
};
let timers = [];
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms = 0) => { timers.push({ at: clock + ms, fn }); realTimeout(run, 0); return { unref() {} }; };
let limit = Infinity; // timers after this moment don't run by themselves
const run = () => {
  const due = timers.filter((t) => t.at <= limit).sort((a, b) => a.at - b.at)[0];
  if (!due) return;
  timers = timers.filter((t) => t !== due);
  clock = Math.max(clock, due.at);
  due.fn();
};
const settle = async () => { for (let i = 0; i < 60; i++) await new Promise((r) => realTimeout(r, 0)); };
const advanceTo = async (t) => { limit = t; for (let i = 0; i < 40 && timers.some((x) => x.at <= t); i++) { run(); await settle(); } clock = Math.max(clock, t); };
const MIN = 60_000;

// ---- a pretend Instagram ----
let ig;
const reset = () => (ig = { containers: new Map(), published: [], calls: [], polls: 0, publish: null, create: null, n: 0 });
reset();
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url); const id = u.pathname.split("/").pop(); const body = o.body && JSON.parse(o.body);
  const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  ig.calls.push({ path: u.pathname, body, token: o.headers.Authorization, at: clock });
  if (id === "me") return json({ user_id: "5551", username: "second" });
  if (id === "media" && !body) return json({ data: ig.feed ?? [] });
  if (id === "media") {
    const no = ig.create?.(body); if (no) return no;
    const c = "c" + ++ig.n; ig.containers.set(c, { body, polls: ig.polls, status: "IN_PROGRESS" }); return json({ id: c });
  }
  if (id === "media_publish") {
    const c = ig.containers.get(body.creation_id);
    const no = ig.publish?.(c, body); if (no) return no;
    c.status = "PUBLISHED"; ig.published.push({ ...c.body, container: body.creation_id, at: clock, token: o.headers.Authorization }); return json({ id: "m" + ig.published.length });
  }
  if (ig.containers.has(id)) {
    const c = ig.containers.get(id); if (c.status === "IN_PROGRESS" && c.polls-- <= 0) c.status = "FINISHED";
    return json({ status_code: c.status, status: c.detail });
  }
  return json({ permalink: "https://www.instagram.com/p/" + id, username: "u" });
};

const store = await import("../lib/store.js");
const posts = await import("../lib/posts.js");
const { saveAccount, getAccounts } = await import("../lib/accounts.js");
await saveAccount({ id: "5551", token: "IGAA-two", username: "second" });
const [one, two] = ["999", "5551"].map((id) => getAccounts().then((l) => l.find((a) => a.id === id)));
const A = await one, B = await two;
const say = console.log; console.error = () => {};
let bad = 0;
const check = (name, ok) => { if (!ok) bad++; say(`${ok ? "PASS" : "FAIL"}  ${name}`); };
const video = [{ url: "https://cdn.example.com/v.mp4", type: "video" }], photo = [{ url: "https://cdn.example.com/p.jpg", type: "image" }];
const inMin = (m) => new Date(clock + m * MIN).toISOString();
const get = async (id, a = A) => store.getPost(a.id, id);

// ---- checks ----
const err = (p) => posts.checkPost({ files: photo, at: inMin(10), ...p }).error;
check("bad posts are refused", err({ files: [] }) && err({ at: inMin(-10) }) && err({ at: "x" }) && err({ files: [{ url: "http://x.com/a.jpg" }] }) && err({ files: [{ url: "https://localhost/a.jpg" }] }) && err({ caption: "x".repeat(2201) }) && err({ caption: "#a ".repeat(31) }) && err({ kind: "story", files: [...photo, ...photo] }) && err({ files: Array(21).fill(photo[0]) }));
const reelOf = (o) => err({ files: [{ ...video[0], ...o }] }), storyOf = (o) => err({ kind: "story", files: [{ ...video[0], ...o }] }), MiB = 1024 * 1024;
check("a video too long or big for where it goes is refused before posting", /60 seconds.*2:05/.test(storyOf({ seconds: 125 })) && /15 minutes/.test(reelOf({ seconds: 1000 })) && /3 seconds/.test(reelOf({ seconds: 2 })) && /300 MB.*400/.test(reelOf({ size: 400 * MiB })) && /100 MB/.test(storyOf({ size: 101 * MiB })) && !reelOf({ seconds: 125, size: 200 * MiB, width: 1080, height: 1920 }) && !storyOf({ seconds: 60 }));
check("a photo of the wrong shape is refused, but fine as a story", /too tall/.test(err({ files: [{ ...photo[0], width: 1080, height: 1920 }] })) && !err({ files: [{ ...photo[0], width: 1080, height: 1350 }] }) && !err({ kind: "story", files: [{ ...photo[0], width: 1080, height: 1920 }] }));
check("Hindi and Marathi hashtags are counted", /30 hashtags/.test(err({ caption: "#मराठी ".repeat(31) })) && !err({ caption: "#मराठी ".repeat(30) }));
check("a draft may be unfinished", !posts.checkPost({ draft: true }).error && !err({}));

// ---- on time ----
let r = await posts.savePost(A, { files: video, caption: "Hello", at: inMin(120) });
const reel = r.post.id;
await posts.tick(); await advanceTo(clock + MIN);
check("nothing happens long before the time", !ig.calls.length && (await get(reel)).status === "scheduled");
const due = Date.parse(r.post.at);
clock = due - 25 * MIN; await posts.tick(); await settle();
check("Instagram prepares it early, without publishing", ig.containers.size === 1 && !ig.published.length);
clock = due - 10 * MIN; await posts.tick(); await settle();
check("a second check doesn't prepare it twice", ig.containers.size === 1);
await advanceTo(due + 2 * MIN);
check("published once, at the exact time, as a reel", ig.published.length === 1 && Math.abs(ig.published[0].at - due) < 2000 && ig.published[0].media_type === "REELS" && ig.published[0].caption === "Hello" && ig.published[0].token === "Bearer IGAA-one");
let p = await get(reel);
check("saved as published, with its link", p.status === "published" && p.mediaId === "m1" && p.permalink.includes("/m1") && (await store.getActivity("999"))[0].type === "published");
await posts.tick(); await posts.processPost({ acctId: "999", id: reel }); await advanceTo(clock + 5 * MIN);
check("later checks never publish it again", ig.published.length === 1);
check("a published post can't be changed", (await posts.savePost(A, { id: reel, files: video, at: inMin(5) })).status === 409 && (await posts.publishNow(A, reel)).status === 409);

// ---- soon, many at once, slow files ----
reset();
r = await posts.savePost(A, { files: photo, at: inMin(3) });
await advanceTo(clock + 4 * MIN);
check("a post due in minutes doesn't wait for the 15-minute check", ig.published.length === 1 && ig.published[0].image_url);
reset(); ig.polls = 25;
r = await posts.savePost(A, { files: video, at: inMin(1) });
await advanceTo(clock + 8 * MIN);
check("a slow file is waited for", ig.published.length === 1 && (await get(r.post.id)).status === "published");
reset(); ig.polls = 1e9;
r = await posts.savePost(A, { files: video, at: inMin(1) });
await advanceTo(clock + 50 * MIN);
check("a file that never gets ready fails with a reason", (await get(r.post.id)).status === "failed" && /finish processing/.test((await get(r.post.id)).error));
reset();
r = await posts.savePost(A, { files: photo, at: inMin(2) });
await Promise.all(Array.from({ length: 5 }, () => { clock = Date.parse(r.post.at); return posts.processPost({ acctId: "999", id: r.post.id }); }));
await advanceTo(clock + 3 * MIN);
check("five workers at the same moment publish once", ig.published.length === 1);

// ---- types ----
reset();
r = await posts.savePost(A, { files: [...photo, ...video], caption: "Two", at: inMin(1) });
const story = await posts.savePost(A, { kind: "story", files: photo, caption: "ignored", at: inMin(1) });
await advanceTo(clock + 3 * MIN);
const car = ig.published.find((x) => x.media_type === "CAROUSEL"), st = ig.published.find((x) => x.media_type === "STORIES");
check("carousel and story", car?.children.split(",").length === 2 && car.caption === "Two" && st && !st.caption && (await get(story.post.id)).status === "published" && ig.published.length === 2);

// ---- changes ----
reset();
r = await posts.savePost(A, { files: photo, caption: "old", at: inMin(20) });
await posts.tick(); await settle();
await posts.savePost(A, { ...r.post, caption: "new", at: inMin(60) });
await advanceTo(clock + 30 * MIN);
check("moved to later: the old time does nothing", !ig.published.length);
clock += 20 * MIN; await posts.tick(); await advanceTo(clock + 15 * MIN);
check("the edited caption is what gets posted", ig.published.length === 1 && ig.published[0].caption === "new");
reset();
r = await posts.savePost(A, { files: photo, at: inMin(5) });
const dr = await posts.savePost(A, { files: photo, at: inMin(5), draft: true });
await posts.deletePost(A, r.post.id); await advanceTo(clock + 10 * MIN); await posts.tick(); await advanceTo(clock + MIN);
check("deleted posts and drafts are never posted", !ig.published.length && !(await get(r.post.id)) && (await get(dr.post.id)).status === "draft");
await posts.publishNow(A, dr.post.id); await advanceTo(clock + MIN);
check("post now works on a draft", ig.published.length === 1);

// ---- things going wrong ----
const answer = (error, status) => new Response(JSON.stringify({ error }), { status });
reset(); let fails = 2;
ig.publish = () => (fails-- > 0 ? answer({ code: 2, message: "try later" }, 500) : null);
r = await posts.savePost(A, { files: photo, at: inMin(1) }); await advanceTo(clock + 30 * MIN);
check("a temporary Instagram error is retried", ig.published.length === 1 && (await get(r.post.id)).status === "published");
reset(); let lost = true;
ig.publish = (c) => { if (lost) { lost = false; c.status = "PUBLISHED"; ig.published.push(c.body); throw new TypeError("connection lost"); } };
r = await posts.savePost(A, { files: photo, at: inMin(1) }); await advanceTo(clock + 30 * MIN);
check("posted but the answer got lost: not posted twice", ig.published.length === 1 && (await get(r.post.id)).status === "published");
reset(); lost = true;
const dm = (await store.upsertAutomation("999", { ...(await store.getAutomations("999"))[0], id: undefined, name: "Late one", scope: "media", mediaIds: [], enabled: false }));
ig.publish = (c) => { if (lost) { lost = false; c.status = "PUBLISHED"; ig.published.push(c.body); ig.feed = [{ id: "m77", caption: "Find me ", timestamp: new Date(clock).toISOString() }, { id: "m1", caption: "Find me", timestamp: new Date(clock - 9e9).toISOString() }]; throw new TypeError("connection lost"); } };
r = await posts.savePost(A, { files: video, caption: "Find me", at: inMin(1), aiContent: true, automationId: dm.id }); await advanceTo(clock + 30 * MIN); p = await get(r.post.id);
const late = (await store.getAutomations("999")).find((x) => x.id === dm.id);
check("then it's found again, so its link and auto-DM are right", p.mediaId === "m77" && /m77/.test(p.permalink) && late.enabled && late.mediaIds.join() === "m77", [p, late]);
check("Instagram is told about AI content, only when it's ticked", ig.published[0].is_ai_generated === true && !("is_ai_generated" in (ig.calls.find((c) => c.body?.caption === "Hello")?.body ?? {})));
reset(); ig.publish = () => { throw new TypeError("connection lost"); };
r = await posts.savePost(A, { files: photo, at: inMin(1) }); await advanceTo(clock + 60 * MIN);
check("never confirmed: warns before trying again", (await get(r.post.id)).status === "failed" && /Check your profile/.test((await get(r.post.id)).error));
reset(); ig.create = () => answer({ code: 10, message: "Application does not have permission for this action" }, 403);
r = await posts.savePost(A, { files: photo, at: inMin(1) }); await advanceTo(clock + 30 * MIN);
p = await get(r.post.id);
check("missing permission: fails once, says what to do", p.status === "failed" && /new token/.test(p.error) && ig.calls.length === 1 && (await store.getActivity("999"))[0].ok === false);
ig.create = null; await posts.publishNow(A, r.post.id); await advanceTo(clock + 2 * MIN);
check("try again after fixing it", (await get(r.post.id)).status === "published" && !(await get(r.post.id)).error);
reset(); r = await posts.savePost(A, { files: photo, at: inMin(100) }); clock += 300 * MIN; await posts.tick(); await advanceTo(clock + MIN);
check("an overdue post still goes out", ig.published.length === 1);

reset(); r = await posts.savePost(A, { files: photo, at: inMin(100) }); clock += 3 * 24 * 60 * MIN; await posts.tick(); await advanceTo(clock + MIN);
check("a post missed by days is not sent by surprise", !ig.published.length && (await get(r.post.id)).status === "failed");

// ---- auto-DM ----
reset();
await store.upsertAutomation("999", { id: "auto1", name: "Kit", enabled: false, scope: "media", mediaIds: ["old"], trigger: { keywords: ["kit"] } });
await posts.savePost(A, { files: video, automationId: "auto1", at: inMin(1) }); await advanceTo(clock + 2 * MIN);
const auto = (await store.getAutomations("999")).find((a) => a.id === "auto1");
check("the chosen auto-DM is added to the new post and switched on", auto.enabled && auto.mediaIds.join() === "old,m1");

// ---- separate accounts ----
reset();
const { createLogin } = await import("../lib/logins.js");
const auth = await import("../api/auth.js"), api = await import("../api/schedule.js"), up = await import("../api/upload.js");
const cookie = (await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password: await createLogin("5551") }) }))).headers.get("set-cookie").split(";")[0];
const ask = (body, c = cookie) => api.POST(new Request("http://x/api/schedule", { method: "POST", headers: { cookie: c }, body: JSON.stringify(body) }));
const mine = (await posts.savePost(A, { files: photo, at: inMin(500) })).post;
const before = JSON.stringify(await store.getPosts("999"));
const tries = await Promise.all([ask({ account: "999", action: "delete", id: mine.id }), ask({ account: "999", action: "publishNow", id: mine.id }), ask({ account: "999", action: "save", post: { files: photo, at: inMin(9) } }), api.GET(new Request("http://x/api/schedule?account=999", { headers: { cookie } }))]);
tries.push(await ask({ account: "5551", action: "publishNow", id: mine.id }), await ask({ account: "5551", action: "save", post: { ...mine } }));
check("one account's login can't see or touch another's posts", tries.every((t) => t.status === 404) && JSON.stringify(await store.getPosts("999")) === before);
check("no login, no access", (await ask({ account: "999", action: "delete", id: mine.id }, "")).status === 401 && (await up.POST(new Request("http://x/api/upload", { method: "POST", body: "{}" }))).status === 401);
r = await (await ask({ account: "5551", action: "save", post: { files: photo, at: inMin(1) } })).json(); await advanceTo(clock + 2 * MIN);
check("it posts as its own account", ig.published.length === 1 && ig.published[0].token === "Bearer IGAA-two" && r.posts.length === 1 && !("container" in r.posts[0]));

// ---- posting order: two posts trade times ----
const [postOne, postTwo, postThree, idea] = [await posts.savePost(A, { files: photo, at: inMin(600), caption: "one" }), await posts.savePost(A, { files: photo, at: inMin(700), caption: "two" }), await posts.savePost(A, { files: photo, at: inMin(750), caption: "three" }), await posts.savePost(A, { files: photo, at: inMin(800), draft: true })].map((x) => x.post);
const atOf = async (id) => (await store.getPost(A.id, id)).at;
let swapped = await posts.swapTimes(A, [postOne.id], [postTwo.id]);
check("two posts trade times and keep the rest", !swapped.error && (await atOf(postOne.id)) === postTwo.at && (await atOf(postTwo.id)) === postOne.at && (await store.getPost(A.id, postOne.id)).caption === "one");
swapped = await posts.swapTimes(A, [postOne.id, postTwo.id], [postThree.id]);
const pair = [await atOf(postOne.id), await atOf(postTwo.id), await atOf(postThree.id)];
check("a post on two platforms moves whole", !swapped.error && pair[0] === postThree.at && pair[1] === postThree.at && pair[2] === postTwo.at);
await store.putPost(A.id, { ...postOne, status: "scheduled" }); await store.putPost(A.id, postTwo); await store.putPost(A.id, { ...postThree, at: postTwo.at });
await store.withLock(`post:${A.id}:${postTwo.id}`, 60, async () => { swapped = await posts.swapTimes(A, [postOne.id], [postTwo.id]); });
check("if one can't move, neither does", swapped.error && (await atOf(postOne.id)) === postOne.at && (await atOf(postTwo.id)) === postTwo.at, swapped);
check("no trading with a draft, a gone post, itself or the same time", (await Promise.all([posts.swapTimes(A, [postOne.id], [idea.id]), posts.swapTimes(A, [postOne.id], ["gone"]), posts.swapTimes(A, [postOne.id], [postOne.id]), posts.swapTimes(A, [postTwo.id], [postThree.id]), posts.swapTimes(A, [], [postOne.id])])).every((x) => x.error) && (await atOf(postOne.id)) === postOne.at);
check("another account's posts can't be traded", (await ask({ account: "999", action: "swap", first: [postOne.id], second: [postTwo.id] })).status === 404 && (await ask({ account: "5551", action: "swap", first: [postOne.id], second: [postTwo.id] })).status === 404 && (await atOf(postOne.id)) === postOne.at);
for (const x of [postOne, postTwo, postThree, idea]) await posts.deletePost(A, x.id);
const { ADDRESS, b2, fakeB2, isB2, putFile } = await import("./fake-b2.mjs"), beforeB2 = globalThis.fetch;
globalThis.fetch = async (url, o) => (isB2(new URL(url.url ?? url).host) ? fakeB2(url, o) : beforeB2(url, o));
const upload = async (account, contentType = "video/mp4", size = 5000) => { const x = await up.POST(new Request("http://x/api/upload", { method: "POST", headers: { cookie }, body: JSON.stringify({ account, contentType, size }) })); return { status: x.status, ...(await x.json()) }; };
b2.denyCors = true; const denied = await upload("5551"); b2.denyCors = false;
check("a limited key still gets its upload, with a hint in case it fails", denied.status === 200 && /all buckets/.test(denied.hint), denied);
b2.cors = [{ corsRuleName: "downloads", allowedOrigins: ["https"], allowedOperations: ["b2_download_file_by_name", "s3_get", "s3_head"], maxAgeSeconds: 3600 }];
const given = await upload("5551"); await upload("5551");
check("browser uploads are switched on once, keeping the bucket's other rules", !given.hint && b2.corsSet === 1 && b2.cors.length === 2 && b2.cors[0].corsRuleName === "downloads" && b2.cors[1].allowedOperations.join() === "s3_put,s3_get", b2.cors);
const may = new URL(given.put);
check("an upload permission covers one file, type and size, in the account's own folder", given.url.startsWith(ADDRESS + "posts/5551/") && /\/[0-9a-f]{18}\/video\.mp4$/.test(given.url) && may.searchParams.get("X-Amz-SignedHeaders") === "content-length;content-type;host" && !given.put.includes("b2-secret"));
check("other accounts, file types and huge files are refused", (await upload("999")).status === 404 && (await upload("5551", "text/html")).status === 400 && (await upload("5551", "video/mp4", 501 * 1024 * 1024)).status === 400 && (await upload("5551", "video/mp4", null)).status === 400);
const files = await import("../lib/files.js"), media = await import("../api/media.js"), look = (key, c = cookie) => media.GET(new Request("http://x/api/media?file=" + encodeURIComponent(key), { headers: { cookie: c } })).then((x) => x.status);
check("only the account's own people can look at a waiting file", (await look("posts/5551/a/v.mp4")) === 302 && (await look("posts/999/a/v.mp4")) === 404 && (await look("posts/5551/../999/v.mp4")) === 404 && (await look("posts/5551/a/v.mp4", "")) === 401);
check("only the account's own files are signed", (await files.openLink(ADDRESS + "posts/5551/a/v.mp4", "5551")).includes("X-Amz-Signature") && !(await files.openLink(ADDRESS + "posts/999/a/v.mp4", "5551")).includes("X-Amz") && (await files.openLink("https://example.com/v.mp4", "5551")) === "https://example.com/v.mp4");
const old = Date.now() - 25 * 3600_000;
putFile("posts/5551/x/old.mp4", Buffer.from("1"), "video/mp4", old); putFile("posts/5551/x/used.mp4", Buffer.from("1"), "video/mp4", old); putFile("posts/5551/x/new.mp4", Buffer.from("1"), "video/mp4"); putFile("posts/gone/x/old.mp4", Buffer.from("1"), "video/mp4", old); putFile("resources/5551/x/old.pdf", Buffer.from("1"), "application/pdf", old);
await store.putPost("5551", { id: "keeps", kind: "post", status: "draft", files: [{ url: ADDRESS + "posts/5551/x/used.mp4", type: "video" }], caption: "", at: null });
await posts.tick(Date.now() + 86400_000 * 0); let left = [...b2.files.keys()];
if (left.length === 5) { await posts.tick(Date.now() + 86400_000); left = [...b2.files.keys()]; } // today's clean-up already ran
check("the daily clean-up removes only old, unused uploads", !left.includes("posts/5551/x/old.mp4") && ["posts/5551/x/used.mp4", "posts/gone/x/old.mp4", "resources/5551/x/old.pdf"].every((k) => left.includes(k)), left);
await store.removePost("5551", "keeps"); b2.files.clear(); b2.versions = [];

// ---- Google Drive links ----
const { driveDownload } = await import("../lib/drive.js"), imp = up;
const ID = "1AbCdEfGhIjKlMnOp_-9";
check("every kind of Drive link is understood", [`https://drive.google.com/file/d/${ID}/view?usp=sharing`, `https://drive.google.com/open?id=${ID}`, `https://drive.google.com/uc?export=download&id=${ID}`, `https://drive.google.com/file/u/1/d/${ID}/edit`].every((l) => driveDownload(l)?.includes("id=" + ID)) && !driveDownload(`https://drive.google.com/drive/folders/${ID}`) && driveDownload(`https://drive.google.com/file/d/${ID}/view?resourcekey=0-ab`).includes("resourcekey=0-ab"));
check("a raw Drive link can't be scheduled", /Google Drive/.test(err({ files: [{ url: `https://drive.google.com/file/d/${ID}/view`, type: "video" }] })));
let drive; const stored = () => [...b2.files].map(([path, f]) => ({ path, ...f }));
const igFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url.url ?? url);
  if (u.startsWith("https://drive.usercontent.google.com/")) return drive();
  return igFetch(url, o);
};
const fileOf = (brand, n = 5000) => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftyp" + brand), Buffer.alloc(n, 7)]);
const serve = (buf, h = {}) => () => new Response(buf, { headers: { "content-type": "application/octet-stream", "content-length": String(buf.length), ...h } });
const page = (text, status = 200) => () => new Response(`<html>${text}</html>`, { status, headers: { "content-type": "text/html" } });
const add = async (o = {}, c = cookie) => { const x = await imp.POST(new Request("http://x/api/upload", { method: "POST", headers: { cookie: c }, body: JSON.stringify({ account: "5551", url: `https://drive.google.com/file/d/${ID}/view?usp=sharing`, ...o }) })); return { status: x.status, ...(await x.json()) }; };
const mp4 = fileOf("isom"); drive = serve(mp4);
let got = await add();
check("a Drive video is copied whole, into the account's own folder", got.status === 200 && got.file.type === "video" && /^posts\/5551\/[0-9a-f]{18}\/video\.mp4$/.test(stored()[0].path) && got.file.url === ADDRESS + stored()[0].path && stored()[0].bytes.equals(mp4) && stored()[0].type === "video/mp4");
drive = serve(fileOf("qt  ")); const mov = await add(); drive = serve(Buffer.concat([Buffer.from([255, 216, 255, 224]), Buffer.alloc(99)])); const jpg = await add();
check("MOV videos and JPG photos too", mov.file?.type === "video" && /mov$/.test(stored()[1].path) && jpg.file?.type === "image");
const big = fileOf("isom", 23 * 1024 * 1024); drive = serve(big); const inParts = await add();
check("a big video is copied in parts, and arrives whole", inParts.file && [...b2.parts.values()].at(-1).parts.length === 3 && b2.files.get(files.keyOf(inParts.file.url)).bytes.equals(big));
drive = serve(big, { "content-length": String(big.length + 9) }); const cut = await add();
check("a big copy that breaks off leaves nothing behind", /stopped sending/.test(cut.error) && b2.aborted === 1 && b2.files.size === 4, [cut, b2.aborted, b2.files.size]);
b2.files.clear();
const bad4 = [];
drive = page("Sign in"); bad4.push([await add(), /Anyone with the link/]);
drive = page("", 404); bad4.push([await add(), /Anyone with the link/]);
drive = page("Quota exceeded"); bad4.push([await add(), /too often/]);
drive = serve(fileOf("heic")); bad4.push([await add(), /isn't an MP4/]);
drive = serve(Buffer.from("just some text here")); bad4.push([await add(), /isn't an MP4/]);
drive = serve(mp4, { "content-length": String(301 * 1024 * 1024) }); bad4.push([await add(), /over 300 MB/]);
drive = serve(mp4, { "content-length": String(101 * 1024 * 1024) }); bad4.push([await add({ use: "story" }), /over 100 MB/]);
bad4.push([await add({ url: "https://example.com/v.mp4" }), /isn't a Google Drive/], [await add({ url: "https://drive.google.com/drive/folders/" + ID }), /one file/]);
check("private, blocked, wrong or huge files are refused with a reason", bad4.every(([x, re]) => x.status === 400 && re.test(x.error)) && !stored().length);
drive = serve(mp4, { "content-length": "9000" }); got = await add();
check("a cut-off download isn't used", /stopped sending/.test(got.error) && !got.file);
drive = serve(mp4);
check("Drive copying is locked to the account", (await add({}, "")).status === 401 && (await add({ account: "999" })).status === 404);
delete process.env.B2_BUCKET;
check("without file storage it says what to do", /B2_ENDPOINT/.test((await add()).error));

const { readdirSync, readFileSync } = await import("node:fs"), root = new URL("../", import.meta.url);
const functions = readdirSync(new URL("api", root)), set = Object.keys(JSON.parse(readFileSync(new URL("vercel.json", root))).functions);
check("fits Vercel's free plan (12 functions), and vercel.json names real files", functions.length <= 12 && set.every((f) => functions.includes(f.replace("api/", ""))));

say(bad ? `\n${bad} failed` : "\nAll scheduling checks passed");
process.exit(bad ? 1 : 0);
