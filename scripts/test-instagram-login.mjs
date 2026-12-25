// Offline test of "Connect Instagram" and token renewal, with Instagram mocked: `npm test`
import crypto from "node:crypto";
Object.assign(process.env, { VERIFY_TOKEN: "v", APP_SECRET: "s", DASHBOARD_PASSWORD: "hunter2", IG_USER_ID: "99900", IG_ACCESS_TOKEN: "IGAA-env", META_APP_ID: "12345", META_APP_SECRET: "meta-app-secret", META_CONFIG_ID: "777" });
for (const k of ["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL", "VERCEL"]) delete process.env[k];

let clock = Date.parse("2030-01-01T10:00:00Z");
const RealDate = Date, DAY = 24 * 3600_000;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } };

let m; const one_ = (id, username) => [{ id, username, name: username }];
const reset = (o = {}) => (m = { shared: one_("17001", "bakery"), declined: [], events: true, renew: true, calls: [], n: 0, ...o }); reset();
const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
const no = (message, code) => J({ error: { message, code } }, 400);
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url), q = u.searchParams; m.calls.push({ url: u, auth: new Headers(o.headers).get("authorization") });
  if (u.href.startsWith("https://graph.facebook.com/v27.0/oauth/access_token?")) {
    if (q.get("client_secret") !== "meta-app-secret") return no("Error validating client secret.", 1);
    return q.get("code") === "good" && q.get("client_id") === "12345" && q.get("redirect_uri") === "https://app.test/api/accounts" ? J({ access_token: "EAA-" + m.shared[0]?.id, token_type: "bearer" }) : no("This authorization code has been used.", 100);
  }
  if (u.pathname === "/v27.0/me/permissions") return J({ data: m.declined.map((permission) => ({ permission, status: "declined" })) });
  if (u.pathname === "/v27.0/me/assigned_instagram_accounts") return J({ data: m.shared });
  if (u.pathname.endsWith("/subscribed_apps")) return m.events ? J({ success: true }) : no("no webhook", 100);
  if (u.pathname === "/refresh_access_token") return m.renew ? J({ access_token: `IGAA-new-${++m.n}`, expires_in: 5183944 }) : no("Session has expired", 190);
  return no("not in this test", 1);
};
const store = await import("../lib/store.js"), acc = await import("../lib/accounts.js"), { createLogin } = await import("../lib/logins.js"), { renewTokens } = await import("../lib/instagram-login.js");
const auth = await import("../api/auth.js"), api = await import("../api/accounts.js"), hook = await import("../api/webhook.js");
let bad = 0; const say = console.log; const errors = []; console.error = (...a) => errors.push(a.join(" ")); console.warn = () => {};
const check = (name, ok, extra) => { if (!ok) { bad++; if (extra !== undefined) say(JSON.stringify(extra)); } say(`${ok ? "PASS" : "FAIL"}  ${name}`); };
const login = async (password) => (await auth.POST(new Request("http://localhost/api/auth", { method: "POST", body: JSON.stringify({ password }) }))).headers.get("set-cookie").split(";")[0];
const make = async (name) => (await acc.saveBrand({ name, color: 1 })).id, one = async (id) => (await acc.getAccounts()).find((a) => a.id === id);
const baking = await make("Baking"), gym = await make("Gym");
const owner = await login("hunter2"), gymLogin = await login(await createLogin(gym));

const start = (brand, cookie = owner) => api.GET(new Request("https://app.test/api/accounts?instagram=" + brand, { headers: { cookie } }));
const back = async (s, code = "good", over = {}) => {
  const state = over.state ?? new URL(s.headers.get("location")).searchParams.get("state");
  const r = await api.GET(new Request(`https://app.test/api/accounts?${code ? "code=" + encodeURIComponent(code) : "error=access_denied"}&state=${state}`, { headers: { cookie: over.cookie ?? s.headers.get("set-cookie").split(";")[0] } }));
  return new URL(r.headers.get("location"), "https://app.test").searchParams.get("instagram");
};
const connect = async (brand, o) => { reset(o); return back(await start(brand)); };

check("starting needs a login, and only for your own brand", (await start(baking, "")).status === 401 && (await start(baking, gymLogin)).status === 404 && (await start(gym, gymLogin)).status === 302);
const s = await start(baking), to = new URL(s.headers.get("location")), q = to.searchParams;
check("Instagram is asked for the right things", to.origin + to.pathname === "https://www.facebook.com/dialog/oauth" && q.get("client_id") === "12345" && q.get("redirect_uri") === "https://app.test/api/accounts" && q.get("config_id") === "777" && q.get("response_type") === "code" && q.get("prompt") === "login" && !to.href.includes("meta-app-secret"));
const other = await start(gym, gymLogin), c = s.headers.get("set-cookie");
check("a login started elsewhere, or for another brand, is refused", (await back(s, "good", { cookie: "" })) === "expired" && (await back(s, "good", { cookie: other.headers.get("set-cookie").split(";")[0] })) === "expired" && (await back(s, "good", { cookie: c.split(";")[0].replace(baking, gym) })) === "expired" && !(await one(baking)).ig && /HttpOnly; Secure/.test(c));
check("cancelled and used links are explained", (await back(s, "")) === "cancelled" && (await back(s, "old")) === "failed");
process.env.META_APP_SECRET = "wrong"; const wrong = await back(s); process.env.META_APP_SECRET = "meta-app-secret";
check("a wrong app secret is named as the reason", wrong === "secret");
check("a switched-off permission is refused", (await connect(baking, { declined: ["instagram_manage_comments"] })) === "permission" && !(await one(baking)).ig);

reset(); const done = await back(s); let b = await one(baking);
check("connected to the right brand, with its token", done === "connected" && b.ig === "17001" && b.token === "EAA-17001" && b.username === "bakery" && b.brand === "Baking" && !(await one(gym)).ig, { done, b });
const sub = m.calls.find((x) => x.url.pathname.endsWith("/subscribed_apps"));
check("its comment and DM events are switched on", sub.url.host === "graph.facebook.com" && sub.url.pathname === "/v27.0/17001/subscribed_apps" && sub.url.searchParams.get("subscribed_fields") === "comments,messages,messaging_postbacks" && sub.auth === "Bearer EAA-17001");
const seen = await (await api.GET(new Request("http://localhost/api/accounts", { headers: { cookie: owner } }))).text(), raw = await store.getShared("accounts");
check("the token is encrypted, and neither it nor the secret reaches the browser", !seen.includes("EAA-") && !seen.includes("meta-app-secret") && !raw.includes("EAA-") && JSON.parse(seen).instagramReady === true);
clock += 11 * 60_000; check("an old login link stops working", (await back(s)) === "expired");

check("one Instagram account can't be in two brands", (await connect(gym)) === "taken" && !(await one(gym)).ig);
check("another account can't replace a brand's own", (await connect(baking, { shared: one_("17002", "gymguy") })) === "different" && (await one(baking)).ig === "17001");
check("two new accounts at once: it doesn't guess", (await connect(gym, { shared: [...one_("17002", "gymguy"), ...one_("17003", "x")] })) === "several" && (await connect(gym, { shared: [] })) === "noaccount" && !(await one(gym)).ig);
reset({ shared: [...one_("17001", "bakery"), ...one_("17002", "gymguy")] }); const byGym = await back(await start(gym, gymLogin));
check("a brand's own login can connect it, even if the login also shares another brand's account", byGym === "connected" && (await one(gym)).ig === "17002" && (await one(gym)).username === "gymguy" && (await one(baking)).token === "EAA-17001", byGym);
check("connected without events says so", (await connect(gym, { shared: one_("17002", "gymguy"), events: false })) === "noevents" && (await one(gym)).token);
const lost = await make("Lost"); reset({ shared: one_("17009", "l") }); const ls = await start(lost); await acc.removeAccount(lost);
check("a brand removed meanwhile isn't brought back", (await back(ls)) === "nobrand" && !(await one(lost)));

const event = (secret) => { const body = JSON.stringify({ object: "instagram", entry: [{ id: "17002", changes: [] }] }); return hook.POST(new Request("http://x/api/webhook", { method: "POST", body, headers: { "x-hub-signature-256": "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex") } })); };
check("events signed with this app's secret are accepted, others not", (await event("meta-app-secret")).status === 200 && (await event("s")).status === 200 && (await event("nope")).status === 401 && (await event("")).status === 401);

// ---- renewal ----
const refreshes = () => m.calls.filter((x) => x.url.pathname === "/refresh_access_token").length;
await acc.saveAccount({ id: baking, ig: "17001", token: "IGAA-a", username: "bakery" }); await acc.saveAccount({ id: gym, ig: "17002", token: "IGAA-b", username: "gymguy" });
const forever = await make("Forever"); await acc.saveAccount({ id: forever, ig: "17005", token: "EAA-f", username: "f" });
reset(); await renewTokens(); check("fresh tokens are left alone", refreshes() === 0);
clock += 8 * DAY; reset(); await renewTokens(); await renewTokens();
check("after a week each pasted token is renewed once, and login tokens never", refreshes() === 2 && (await one(forever)).token === "EAA-f" && /IGAA-new/.test((await one(baking)).token) && /IGAA-new/.test((await one(gym)).token) && (await one(baking)).token !== (await one(gym)).token && (await one(baking)).username === "bakery");
check("the account from Vercel's settings is left as it is", (await one("99900")).token === "IGAA-env");
const before = (await one(gym)).token; clock += 8 * DAY; reset({ renew: false }); await renewTokens(); const tries = refreshes(); await renewTokens(); clock += DAY; await renewTokens();
check("a failed renewal keeps the old token and tries again the next day", (await one(gym)).token === before && tries === 2 && refreshes() === 4);
await acc.replaceToken(gym, "something else", "IGAA-late"); check("a late renewal never overwrites a newer token", (await one(gym)).token === before);
check("no token or secret is written to the logs", errors.length > 0 && !errors.join().match(/IGAA-|EAA-|app-secret/), errors);

delete process.env.META_CONFIG_ID; check("without the app's keys it says what to set", (await start(gym, await login("hunter2"))).status === 409);
say(bad ? `\n${bad} failed` : "\nAll Instagram login checks passed");
process.exit(bad ? 1 : 0);
