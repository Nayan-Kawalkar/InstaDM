// Offline test of Claude's scheduling tools, through /api/mcp with real keys: `npm test`
process.env.VERIFY_TOKEN = "v"; process.env.APP_SECRET = "s"; process.env.DASHBOARD_PASSWORD = "hunter2";
process.env.IG_USER_ID = "999"; process.env.IG_ACCESS_TOKEN = "IGAA-one";
process.env.GOOGLE_CLIENT_ID = "a"; process.env.GOOGLE_CLIENT_SECRET = "b"; process.env.STATS_TIMEZONE = "Asia/Kolkata";
for (const k of ["KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "VERCEL"]) delete process.env[k];

import crypto from "node:crypto";
import { ADDRESS, b2, fakeB2, HOST, putFile } from "./fake-b2.mjs";
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(5000, 7)]);
let privateFile = false, instagramFile = true; const copies = b2.saved, deleted = b2.deleted;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url.url ?? url);
  if (u.host === HOST) return fakeB2(url, o);
  if (u.hostname === "drive.usercontent.google.com") return privateFile ? new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }) : new Response(mp4, { headers: { "content-type": "application/octet-stream", "content-length": String(mp4.length) } });
  if (/graph\.instagram\.com/.test(u.host) && u.pathname.endsWith("/m77")) return instagramFile ? Response.json({ media_type: "VIDEO", media_url: "https://scontent.cdninstagram.com/v.mp4" }) : Response.json({ media_type: "VIDEO" });
  if (u.host === "scontent.cdninstagram.com") return new Response(mp4, { headers: { "content-type": "video/mp4" } });
  return Response.json({ error: { message: "not in this test" } }, { status: 500 });
};
const store = await import("../lib/store.js"), accounts = await import("../lib/accounts.js");
const { createClaudeKey } = await import("../lib/claude-key.js"), mcp = await import("../api/mcp.js"), sched = await import("../api/schedule.js"), auth = await import("../api/auth.js");
let bad = 0; const say = console.log; console.error = () => {};
const check = (name, ok, extra) => { if (!ok) { bad++; if (extra !== undefined) say(JSON.stringify(extra)); } say(`${ok ? "PASS" : "FAIL"}  ${name}`); };

const channel = (id, title) => store.setShared("youtube:" + id, JSON.stringify({ id: "UC" + id, title, token: accounts.encrypt("r") }));
await accounts.saveBrand({ id: "999", name: "AI Automation", color: 0 }); await channel("999", "AI TV");
const gym = (await accounts.saveBrand({ name: "Gym Tips", color: 1 })).id; await channel(gym, "Gym TV");
const empty = (await accounts.saveBrand({ name: "New One", color: 2 })).id;
const [all, gymKey] = [await createClaudeKey(), await createClaudeKey(gym)];
const rpc = async (method, params, key) => (await mcp.POST(new Request("http://x/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), headers: { authorization: `Bearer ${key}` } }))).json();
const call = async (name, args, key = all) => { const r = (await rpc("tools/call", { name, arguments: args }, key)).result, text = r.content[0].text; return r.isError ? { error: text } : JSON.parse(text); };
const AI = "AI Automation", GYM = "Gym Tips", link = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing";
const later = (h) => new Date(Math.floor((Date.now() + h * 3600_000) / 60_000) * 60_000).toISOString();
const rows = (id = "999") => store.getPosts(id);

const tools = (await rpc("tools/list", {}, all)).result.tools.map((t) => t.name);
check("Claude is offered the scheduling tools", ["list_posts", "schedule_post", "publish_post_now", "delete_post"].every((t) => tools.includes(t)));

const first = await call("list_posts", { account: AI });
const slots = first.next_free_times ?? [];
check("the schedule shows posting times and free ones in local time", first.posting_times.join() === "09:00,19:30" && slots.length === 6 && slots.every((t) => /T(09:00|19:30):00\+05:30$/.test(t) && Date.parse(t) > Date.now()) && first.youtube === "AI TV", first);

// one video, both platforms
let a = await call("schedule_post", { account: AI, files: [link], caption: "3 AI tools I use daily #ai #tools\nMore below", at: slots[0] });
let p = await rows(), id = a.saved?.id;
check("one video goes to both platforms, copied once", p.length === 2 && copies.length === 1 && copies[0].startsWith("posts/999/") && p[0].files[0].url === p[1].files[0].url && p.every((x) => x.status === "scheduled" && x.group === id && Date.parse(x.at) === Date.parse(slots[0])), a);
check("the YouTube title comes from the caption", p.find((x) => x.platform === "youtube").title === "3 AI tools I use daily");
const cookie = (await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password: "hunter2" }) }))).headers.get("set-cookie").split(";")[0];
const dash = await (await sched.GET(new Request("http://x/api/schedule?account=999", { headers: { cookie } }))).json();
check("the dashboard shows it too", dash.posts.length === 2);
let l = await call("list_posts", { account: AI });
check("it's listed as one post and its time is taken", l.planned.length === 1 && l.planned[0].id === id && l.planned[0].at === slots[0] && !l.next_free_times.includes(slots[0]), l);

// changes
a = await call("schedule_post", { account: AI, id, at: slots[1] }); p = await rows();
check("moving keeps everything else", p.length === 2 && p.every((x) => Date.parse(x.at) === Date.parse(slots[1]) && x.caption.startsWith("3 AI tools")) && !deleted.length && a.saved.id === id, a);
await call("schedule_post", { account: AI, id, platforms: ["youtube"], youtube_title: "New title" }); p = await rows();
check("a platform can be dropped, and the shared video stays", p.length === 1 && p[0].title === "New title" && !deleted.length, p);
a = await call("schedule_post", { account: AI, id, platforms: ["instagram", "youtube"] }); p = await rows();
check("and added back", p.length === 2 && a.saved.id === id && p.every((x) => x.group === id), a);

// brands
const g = await call("schedule_post", { account: GYM, files: [link], caption: "Leg day", at: later(30) }, gymKey);
check("a brand without Instagram posts to YouTube only", Object.keys(g.saved?.platforms ?? {}).join() === "youtube" && copies.at(-1).startsWith(`posts/${gym}/`), g);
const cross = [await call("list_posts", { account: AI }, gymKey), await call("schedule_post", { account: AI, files: [link], caption: "x", at: later(5) }, gymKey), await call("schedule_post", { account: AI, id, caption: "x" }, gymKey), await call("delete_post", { account: AI, id }, gymKey), await call("publish_post_now", { account: AI, id }, gymKey), await call("delete_post", { account: GYM, id }, gymKey), await call("schedule_post", { account: AI, id: g.saved.id, caption: "x" })];
check("a brand's Claude can't see or touch another brand's schedule", cross.every((x) => x.error) && (await rows()).length === 2 && (await rows()).every((x) => x.caption.startsWith("3 AI")) && (await rows(gym)).length === 1, cross);
check("a brand with nothing connected is explained", /no Instagram or YouTube/.test((await call("schedule_post", { account: "New One", files: [link], at: later(5) })).error) && !(await rows(empty)).length);

// mistakes
const count = copies.length;
const no = async (args, re) => { const r = await call("schedule_post", { account: AI, files: [link], caption: "Hi", at: later(5), ...args }); return re.test(r.error ?? "") || say("  got", JSON.stringify(r)); };
check("mistakes come back in plain words", (await no({ at: undefined }, /Say when/)) && (await no({ at: "2030-01-05T10:00" }, /UTC offset/)) && (await no({ at: "tomorrow" }, /UTC offset/)) && (await no({ files: ["https://example.com/page"] }, /Google Drive share link/)) && (await no({ files: [] }, /Add a photo or video/)) && (await no({ auto_dm_id: "nope" }, /No auto-DM/)) && (await no({ platforms: ["tiktok"] }, /instagram/)) && (await no({ platforms: ["instagram", "youtube"], files: ["https://example.com/v.mp4"] }, /upload the video|Drive/)));
const before = deleted.length, made = copies.length;
const past = await call("schedule_post", { account: AI, files: [link], caption: "Hi", at: later(-5) });
check("a refused post leaves no post and no stray file", /passed/.test(past.error) && copies.length === made + 1 && deleted.length === before + 1 && (await rows()).length === 2, { past, deleted });
privateFile = true; const priv = await no({}, /Anyone with the link/); privateFile = false;
const token = process.env.B2_BUCKET; delete process.env.B2_BUCKET; const noStore = await no({}, /file storage/); process.env.B2_BUCKET = token;
check("a private Drive file and missing storage are explained", priv && noStore);

// photos, stories, drafts
const pic = await call("schedule_post", { account: AI, files: ["https://example.com/a.jpg", "https://example.com/b.jpg"], caption: "Slides", at: later(50) });
check("photos go to Instagram only, and it says so", Object.keys(pic.saved.platforms).join() === "instagram" && /one video/.test(pic.note), pic);
const story = await call("schedule_post", { account: AI, files: ["https://example.com/a.jpg"], story: true, at: later(51) });
check("a story is Instagram only", story.saved?.story === true && Object.keys(story.saved.platforms).join() === "instagram", story);
const d = await call("schedule_post", { account: AI, caption: "Idea", draft: true });
const d2 = await call("schedule_post", { account: AI, id: d.saved?.id, caption: "Better idea" });
const d3 = await call("schedule_post", { account: AI, id: d.saved?.id, files: [link], at: later(60), draft: false });
check("a draft stays a draft until it's scheduled", Object.values(d2.saved.platforms).every((x) => x.status === "draft") && Object.values(d3.saved.platforms).length === 2 && Object.values(d3.saved.platforms).every((x) => x.status === "scheduled"), [d, d2, d3]);

// a post made in the dashboard for one platform has no group
await store.putPost("999", { id: "solo", platform: "instagram", group: null, kind: "post", files: [{ url: "https://example.com/v.mp4", type: "video" }], caption: "Solo", at: later(70), status: "scheduled", shareToFeed: false, automationId: null });
const solo = await call("schedule_post", { account: AI, id: "solo", caption: "Solo 2" });
const kept = await store.getPost("999", "solo");
check("a dashboard post keeps its id and settings", solo.saved?.id === "solo" && kept.caption === "Solo 2" && kept.shareToFeed === false, solo);

// titles and descriptions
const long = "एआय ऑटोमेशन वापरून तुमचा व्यवसाय कसा वाढवायचा ते आज आपण अगदी सोप्या भाषेत आणि उदाहरणांसह शिकणार आहोत मित्रांनो नक्की पहा";
const t1 = await call("schedule_post", { account: AI, files: [link], caption: long + " #मराठी #व्यवसाय\nComment LINK", youtube_description: "Links are below", at: later(90) }), title1 = t1.saved?.youtube_title ?? "";
check("a long Marathi title ends at a whole word, without hashtags", title1.length > 60 && title1.length <= 100 && !title1.includes("#") && long.startsWith(title1 + " "), title1);
check("YouTube can have its own description", t1.saved?.youtube_description === "Links are below" && t1.saved.caption.includes("Comment LINK"), t1);
const t2 = await call("schedule_post", { account: AI, id: t1.saved?.id, caption: "Short one #new" });
check("a new caption gives a new title, but keeps the own description", t2.saved?.youtube_title === "Short one" && t2.saved.youtube_description === "Links are below", t2);
await call("schedule_post", { account: AI, id: t1.saved?.id, youtube_title: "My title" }); const t3 = await call("schedule_post", { account: AI, id: t1.saved?.id, caption: "Other", ai_content: true });
check("a title someone wrote stays, and the AI label is on both", t3.saved?.youtube_title === "My title" && t3.saved.ai_content === true && (await rows()).filter((x) => x.group === t1.saved.id).every((x) => x.aiContent), t3);
const ghost = await call("schedule_post", { account: AI, files: [ADDRESS + "posts/999/000000000000000000/never.mp4"], caption: "x", at: later(91) });
check("a file that was never uploaded can't be scheduled", /isn't in storage/.test(ghost.error), ghost);
await call("delete_post", { account: AI, id: t1.saved?.id });

// after posting
const [ig, yt] = ["instagram", "youtube"].map((x) => (p = p.find ? p : []).find((q) => q.platform === x));
await store.putPost("999", { ...ig, status: "published", publishedAt: new Date().toISOString(), permalink: "https://www.instagram.com/p/x" });
await store.putPost("999", { ...yt, status: "failed", error: "Connect the channel again" });
l = await call("list_posts", { account: AI }); const half = l.planned.find((x) => x.id === id);
check("a failure shows its reason", half.platforms.youtube.problem === "Connect the channel again" && half.platforms.instagram.link, half);
check("what's already posted can't be posted twice", /already on instagram/.test((await call("schedule_post", { account: AI, id, platforms: ["instagram", "youtube"], at: later(9) })).error));
await call("schedule_post", { account: AI, id, at: later(9) }); p = await rows();
check("fixing it only changes the failed platform", p.find((x) => x.id === ig.id).status === "published" && p.find((x) => x.id === yt.id).status === "scheduled");
await store.putPost("999", { ...(await store.getPost("999", ig.id)), status: "published" }); await store.putPost("999", { ...(await store.getPost("999", yt.id)), status: "failed", error: "x" });
const now = await call("publish_post_now", { account: AI, id }); p = await rows();
check("post now retries only the failed one", now.posting && p.find((x) => x.id === ig.id).status === "published" && Date.parse(p.find((x) => x.id === yt.id).at) <= Date.now(), now);

// files from Claude's computer
const permission = (r) => { const u = new URL(r.run.match(/"(https:[^"]+)"$/)[1]); return { key: decodeURIComponent(u.pathname.split("/").slice(2).join("/")), signs: u.searchParams.get("X-Amz-SignedHeaders"), life: Number(u.searchParams.get("X-Amz-Expires")) }; };
const up = await call("upload_file", { account: AI, use: "post", filename: "C:\\Videos\\My \"best\" $(clip).MP4", size_bytes: 5000 }), may = permission(up);
check("an upload permission covers one file of one type and size, for an hour", /^posts\/999\/[0-9a-f]{18}\/My-best-clip\.mp4$/.test(may.key) && may.signs === "content-length;content-type;host" && may.life === 3600 && up.run.includes('-H "Content-Type: video/mp4"') && !up.run.includes(process.env.B2_APPLICATION_KEY) && up.url === ADDRESS + may.key, [up, may]);
check("it needs the file's size, and refuses huge ones", (await call("upload_file", { account: AI, use: "post", filename: "a.mp4" })).error && /500 MB/.test((await call("upload_file", { account: AI, use: "post", filename: "a.mp4", size_bytes: 501 * 1024 * 1024 })).error));
putFile(may.key, mp4, "video/mp4"); const mine = up.url;
const auto = await call("save_auto_dm", { account: AI, name: "Guide", keywords: ["guide"], links: [{ title: "Guide", url: "https://a.example/g" }] });
check("an auto-DM can be made before its post, switched off", auto.saved?.enabled === false && /auto_dm_id/.test(auto.note), auto);
const whole = await call("schedule_post", { account: AI, files: [mine], caption: "Comment GUIDE", at: later(80), auto_dm_id: auto.saved?.id });
check("an uploaded video goes to both platforms with its auto-DM", Object.keys(whole.saved?.platforms ?? {}).length === 2 && whole.saved.auto_dm_id === auto.saved.id, whole);
const pdfUp = await call("upload_file", { account: AI, use: "resource", filename: "Guide.pdf", size_bytes: 9 }), pdf = permission(pdfUp), pdfLink = pdfUp.url;
putFile(pdf.key, Buffer.from("%PDF-1.7 "), "application/pdf"); putFile(pdf.key, Buffer.from("%PDF-1.8 "), "application/pdf"); for (const x of ["a", "b"]) putFile("resources/999/000000000000000000/" + x + ".pdf", Buffer.from("x"), "application/pdf");
const media = await import("../api/media.js"), open = (path) => media.GET(new Request("https://x.example" + path));
const direct = await open(new URL(pdfLink).pathname), rewritten = await open("/api/media?resource=" + pdf.key.slice(10));
check("anyone with a resource's link gets the file, before or after Vercel's rewrite", /^https:\/\/[^/]+\/files\/999\/[0-9a-f]{18}\/Guide\.pdf$/.test(pdfLink) && (await (await fakeB2(direct.headers.get("location"))).text()) === "%PDF-1.8 " && rewritten.status === 302, [pdfLink, direct.status, rewritten.status]);
check("nothing else in the bucket can be opened that way", (await open("/files/" + may.key)).status === 404 && (await open("/files/../" + may.key)).status !== 302 && (await open("/api/media?file=" + may.key)).status === 401);
await call("save_auto_dm", { account: AI, id: auto.saved.id, links: [{ title: "Guide", url: pdfLink }] });
const res = await call("list_resources", { account: AI }), used = await call("delete_resource", { account: AI, url: pdfLink });
check("a resource is listed with its auto-DM and can't be deleted while used", pdf.key.startsWith("resources/999/") && res.length === 3 && res.find((f) => f.url === pdfLink)?.sent_by.join() === "Guide" && /still sends/.test(used.error), [res, used]);
check("another brand's Claude can't delete it", (await call("delete_resource", { account: GYM, url: pdfLink }, gymKey)).error && (await call("upload_file", { account: AI, use: "post", filename: "a.mp4", size_bytes: 9 }, gymKey)).error);
await call("save_auto_dm", { account: AI, id: auto.saved.id, links: [{ url: "https://a.example/g" }] });
check("once unused it can be deleted", (await call("delete_resource", { account: AI, url: pdfLink })).deleted === "Guide.pdf" && deleted.includes(pdf.key) && !b2.versions.some((v) => v.key === pdf.key));
check("web pages, scripts and nameless files are refused", (await Promise.all(["x.html", "x.svg", "x.exe", "x.constructor", "x"].map((filename) => call("upload_file", { account: AI, use: "resource", filename, size_bytes: 9 })))).every((r) => /ending in/.test(r.error)));

// posting something again, and moving it to drafts
{
  const upload = await import("../api/upload.js"), up = `${ADDRESS}posts/999/${"a".repeat(18)}/again.mp4`, key = up.slice(ADDRESS.length), group = "again-1", cookie = (await auth.POST(new Request("http://x/api/auth", { method: "POST", body: JSON.stringify({ password: "hunter2" }) }))).headers.get("set-cookie").split(";")[0];
  putFile(key, mp4, "video/mp4");
  const base = { group, kind: "post", files: [{ url: up, type: "video", seconds: 20 }], caption: "Old hit\nComment LINK", aiContent: true, shareToFeed: true, automationId: null, at: later(-30), status: "published", publishedAt: later(-1), createdAt: later(-40) };
  await store.putPost("999", { ...base, id: "ig1", platform: "instagram", mediaId: "m77" }); await store.putPost("999", { ...base, id: "yt1", platform: "youtube", title: "Own title", permalink: "https://youtu.be/x" });
  const web = async (body, mod = sched) => { const r = await mod.POST(new Request("http://x/api", { method: "POST", headers: { cookie }, body: JSON.stringify({ account: "999", ...body }) })); return { status: r.status, ...(await r.json()) }; };
  const again = () => web({ again: ["ig1", "yt1"] }, upload), left = async (id) => store.getPost("999", id);
  check("within a day, the same file is used", (await again()).files[0].url === up);
  const copy = (files, o = {}) => ["instagram", "youtube"].map((platform) => ({ platform, kind: "post", files, caption: "Old hit", title: "Own title", at: null, draft: true, ...o }));
  const kept = (await web({ action: "save", posts: copy(base.files) })).posts.filter((p) => p.status === "draft" && p.files[0]?.url === up);
  check("a posted one is copied to drafts, and stays posted", kept.length === 2 && kept[0].group === kept[1].group && kept[0].group !== group && (await left("ig1")).status === "published");

  // covers
  const media = await import("../api/media.js"), jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(900, 3)]);
  const cover = (o = {}) => media.GET(new Request("http://x/api/media?cover=" + encodeURIComponent(key), { headers: { cookie }, ...o }));
  const reads = async (k) => (await web({ coverOf: up, image: k.toString("base64"), width: 1080, height: 1920, seconds: 21 }, upload)).cover;
  check("a page or script can't be kept as a cover", !(await reads(Buffer.from("<html>".repeat(50)))) && (await cover()).status === 404);
  check("a small cover is kept, on every post with that video", (await reads(jpg)) === true && (await store.getPosts("999")).filter((p) => p.files.some((f) => f.url === up)).every((p) => p.files[0].cover === true && p.files[0].width === 1080 && p.files[0].seconds === 20));
  const shown = await cover();
  check("browsers keep it, and only signed-in people see it", shown.status === 200 && /immutable/.test(shown.headers.get("cache-control")) && Buffer.from(await shown.arrayBuffer()).equals(jpg) && (await cover({ headers: {} })).status === 401);
  check("another brand can't add one", !(await web({ account: gym, coverOf: up, image: jpg.toString("base64") }, upload)).cover);
  const moved = (await web({ action: "save", posts: (await store.getPosts("999")).filter((p) => kept.some((k) => k.id === p.id)).map((p) => ({ ...p, draft: true, caption: "Changed" })) })).posts.filter((p) => kept.some((k) => k.id === p.id));
  check("it stays when the post is changed", moved.length === 2 && moved.every((p) => p.files[0].cover === true));

  const old = { publishedAt: later(-30) };
  for (const id of ["ig1", "yt1"]) await store.putPost("999", { ...(await left(id)), ...old });
  await (await import("../lib/posts.js")).tick();
  check("the day-after cleaning leaves a file that a draft still needs", (await left("ig1")).filesGone && !deleted.includes(key) && !deleted.includes(key + ".cover.jpg"));
  await web({ action: "delete", ids: kept.map((p) => p.id) });
  check("and it goes with the draft, cover too", deleted.includes(key) && deleted.includes(key + ".cover.jpg"));
  check("a deleted file can't be scheduled again by accident", /deleted a day after/.test((await web({ action: "save", posts: copy(base.files, { at: later(9), draft: false }) })).error));

  const back = (await again()).files;
  check("later, the video comes back from Instagram into our storage", back.length === 1 && back[0].url !== up && back[0].type === "video" && b2.files.get(decodeURIComponent(back[0].url.slice(ADDRESS.length)))?.bytes.length === mp4.length, back);
  check("another brand can't take it", (await web({ account: gym, again: ["ig1"] }, upload)).files.length === 0);
  const r = await call("schedule_post", { account: AI, post_again: group, at: later(50) });
  check("Claude can post it again too, on both, with its own title", r.saved?.id !== group && r.saved.platforms.instagram.status === "scheduled" && r.saved.platforms.youtube.status === "scheduled" && r.saved.youtube_title === "Own title" && r.saved.ai_content && (await left("ig1")).status === "published", r);
  check("but not without a time, or one that isn't posted yet", /when to post/.test((await call("schedule_post", { account: AI, post_again: group })).error) && /hasn't been posted/.test((await call("schedule_post", { account: AI, post_again: r.saved.id, at: later(60) })).error));
  const drafted = await call("schedule_post", { account: AI, id: r.saved.id, draft: true });
  check("a planned one moves back to drafts", drafted.saved.platforms.instagram.status === "draft" && drafted.saved.platforms.youtube.status === "draft" && drafted.saved.files.length === 1);
  instagramFile = false;
  check("without the file, it says so", (await again()).files.length === 0 && /for the video again/.test((await call("schedule_post", { account: AI, post_again: group, at: later(70) })).error));
  await call("delete_post", { account: AI, id: r.saved.id });
  for (const id of ["ig1", "yt1"]) await store.removePost("999", id);
}

// settings and numbers
const set = await call("change_settings", { account: AI, posting_times: ["18:00", "08:15"] });
check("posting times change, and only valid ones", set.posting_times?.join() === "08:15,18:00" && set.send_links_if_follow_unknown === true && (await call("change_settings", { account: AI, posting_times: ["25:00"] })).error && (await store.getSettings("999")).postingTimes.length === 2 && (await store.getSettings(gym)).postingTimes.join() === "09:00,19:30", set);
await store.incrStat("999", auto.saved.id, "delivered");
const won = await call("get_results", { account: AI, days: 7 });
check("daily results name the auto-DM", won.at(-1)?.auto_dms.some((x) => x.name === "Guide" && x.delivered === 1), won);
check("YouTube numbers need a channel", /no YouTube/.test((await call("list_youtube_videos", { account: "New One" })).error));

// delete
const gone = await call("delete_post", { account: AI, id: d3.saved.id });
check("deleting removes both, with the video", gone.platforms?.length === 2 && !(await rows()).some((x) => x.group === d3.saved.id) && deleted.some((u) => u.includes("posts/999/")), gone);
const log = await store.getActivity("999");
check("Activity shows what Claude did", ["claude_post", "claude_post_delete"].every((t) => log.some((e) => e.type === t && e.automation)));

say(bad ? `\n${bad} failed` : "\nAll Claude scheduling checks passed");
process.exit(bad ? 1 : 0);
