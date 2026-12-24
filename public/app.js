// InstaDM dashboard — vanilla JS, no build step.

import { lineChart, sparkline } from "/charts.js";

const $app = document.getElementById("app");
const LIMIT = { button: 20, text: 640, resources: 10 };
const VIEWS = ["overview", "automations", "reels", "activity", "accounts", "settings"];

const state = {
  authed: false,
  passwordConfigured: true,
  data: null, // { automations, settings, stats, activity, account, status }
  accountId: localStorage.getItem("instadm_account"), // the account being managed
  acc: null, // Accounts page: { accounts, unknown, claude }
  newKey: "", // Claude key, shown once
  media: [],
  mediaAfter: null,
  mediaState: "idle", // idle | loading | done | error
  mediaError: "",
  view: viewFromHash(),
  editor: null, // { draft, isNew, errors, original, tab, pickerFilter, keywordInput }
  autoFilter: "",
  reelSearch: "",
  reelFilter: "all", // all | with | without
  range: Number(localStorage.getItem("instadm_range")) || 30, // days shown on the overview
  autoStatus: "all", // all | on | off
  autoSort: "newest", // newest | comments | delivered | name
  actFilter: "all", // all | delivered | follow | failed | claude
  actSearch: "",
};

// ---------- icons ----------
const ICON = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  automations: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  reels: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M3 8.5h18M8.5 3l2.5 5.5M14.5 3l2.5 5.5M10.5 12.5v5l4.5-2.5z"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  accounts: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  send: '<path d="M22 2 11 13M22 2l-7 20-4-9-9-4z"/>',
  userplus: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/>',
  alert: '<path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>',
};
const icon = (n, s = 18) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] ?? ""}</svg>`;
const BRAND_MARK = `<span class="brand-mark" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M3 5h18v11H10l-5 4v-4H3z"/></svg></span>`;

// ---------- utils ----------
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clone = (o) => JSON.parse(JSON.stringify(o));
const fmtNum = (n) => new Intl.NumberFormat().format(n ?? 0);
const plural = (n, w) => `${fmtNum(n)} ${w}${n === 1 ? "" : "s"}`;
function timeAgo(iso) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}
function setPath(o, p, v) {
  const ks = p.split(".");
  const last = ks.pop();
  ks.reduce((x, k) => (x[k] ??= {}), o)[last] = v;
}
const isUrl = (s) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(String(s).trim());
const isMobile = () => matchMedia("(max-width: 860px)").matches;

function viewFromHash() {
  const v = location.hash.replace("#", "");
  return VIEWS.includes(v) ? v : "overview";
}

function toast(msg, bad = false) {
  const el = document.createElement("div");
  el.className = "toast" + (bad ? " bad" : "");
  el.setAttribute("role", bad ? "alert" : "status");
  el.textContent = msg;
  document.getElementById("toasts").append(el);
  setTimeout(() => el.remove(), bad ? 5000 : 2600);
}

// Promise-based confirm dialog (replaces window.confirm)
function askConfirm({ title, body = "", confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById("dialog-root");
    const prevFocus = document.activeElement;
    root.innerHTML = `
      <div class="dialog-backdrop">
        <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-b">
          <h3 id="dlg-t">${esc(title)}</h3>
          ${body ? `<p id="dlg-b">${esc(body)}</p>` : ""}
          <div class="dialog-actions">
            <button class="btn" data-dlg="0">Cancel</button>
            <button class="btn ${danger ? "danger-solid" : "primary"}" data-dlg="1">${esc(confirmLabel)}</button>
          </div>
        </div>
      </div>`;
    const done = (v) => {
      root.innerHTML = "";
      document.removeEventListener("keydown", onKey, true);
      prevFocus?.focus?.();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        done(false);
      }
    };
    document.addEventListener("keydown", onKey, true);
    root.querySelector('[data-dlg="1"]').focus();
    root.onclick = (e) => {
      const b = e.target.closest("[data-dlg]");
      if (b) done(b.dataset.dlg === "1");
      else if (e.target.classList.contains("dialog-backdrop")) done(false);
    };
  });
}

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== "/api/auth") {
    state.authed = false;
    state.editor = null;
    render();
    throw new Error("Your session expired. Please log in again.");
  }
  if (!res.ok) throw Object.assign(new Error(data.error || `Something went wrong (${res.status})`), { data });
  return data;
}

// ---------- data helpers ----------
const automations = () => state.data?.automations ?? [];
const mediaById = (id) => state.media.find((m) => m.id === id);
function appliesTo(a, mediaId) {
  if (a.scope === "all") return !a.excludeMediaIds.includes(mediaId);
  return a.mediaIds.includes(mediaId);
}
function autosForMedia(id) {
  return automations()
    .filter((a) => appliesTo(a, id))
    .sort((x, y) => (x.scope === "media" ? 0 : 1) - (y.scope === "media" ? 0 : 1));
}
const statOf = (id, k) => state.data?.stats?.[id]?.[k] ?? 0;
function captionShort(m, n = 40) {
  const c = (m?.caption ?? "").replace(/\s+/g, " ").trim();
  return c ? (c.length > n ? c.slice(0, n - 1) + "…" : c) : "No caption";
}
const mediaTypeLabel = (t) => (t === "REEL" ? "Reel" : t === "CAROUSEL_ALBUM" ? "Carousel" : t === "VIDEO" ? "Video" : "Photo");

async function loadData() {
  const asked = state.accountId;
  const data = await api("/api/data" + (asked ? `?account=${encodeURIComponent(asked)}` : ""));
  if (state.accountId !== asked) return; // switched again while loading
  state.data = data;
  state.accountId = data.accountId;
  if (data.accountId) localStorage.setItem("instadm_account", data.accountId);
}

// ---------- accounts ----------
const accounts = () => state.data?.accounts ?? [];
const accLabel = (a) => (a.username ? "@" + a.username : `Account …${a.id.slice(-4)}`);
const avatar = (a, size = 32) =>
  `<span class="avatar" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px" aria-hidden="true">${esc((a?.username ?? "?")[0].toUpperCase())}${a?.picture ? `<i style="background-image:url('${esc(a.picture)}')"></i>` : ""}</span>`;
const currentAccount = () => accounts().find((a) => a.id === state.accountId);

async function switchAccount(id) {
  state.accountId = id;
  state.media = [];
  state.mediaAfter = null;
  state.mediaState = "idle";
  state.autoFilter = state.reelSearch = "";
  state.reelFilter = "all";
  state.data = null;
  render();
  await start();
}

async function loadAccounts() {
  try {
    state.acc = await api("/api/accounts");
  } catch (e) {
    toast(e.message, true);
  }
  if (state.view === "accounts") renderMain();
}

async function accountAction(body) {
  const r = await api("/api/accounts", { method: "POST", body });
  state.acc = r;
  return r;
}

function switcherHtml(id) {
  return `<label class="switcher">${avatar(currentAccount(), 28)}<span class="sr-only">Instagram account</span>
    <select id="${id}" data-act="switch-account">
      ${accounts().map((a) => `<option value="${esc(a.id)}" ${a.id === state.accountId ? "selected" : ""}>${esc(accLabel(a))}</option>`).join("")}
      <option value="+" ${state.accountId ? "" : "selected"}>${accounts().length ? "Manage accounts…" : "Add an account…"}</option>
    </select></label>`;
}

async function loadMedia(more = false) {
  if (state.mediaState === "loading") return;
  const id = state.accountId;
  if (!id) return;
  state.mediaState = "loading";
  rerenderMediaAreas();
  try {
    const q = more && state.mediaAfter ? `&after=${encodeURIComponent(state.mediaAfter)}` : "";
    const r = await api(`/api/media?account=${encodeURIComponent(id)}${q}`);
    if (state.accountId !== id) return; // switched account while loading
    state.media = more ? [...state.media, ...r.items] : r.items;
    state.mediaAfter = r.after;
    state.mediaState = "done";
  } catch (e) {
    if (state.accountId !== id) return;
    state.mediaState = "error";
    state.mediaError = e.message;
  }
  rerenderMediaAreas();
}

function rerenderMediaAreas() {
  if (state.editor) renderEditor();
  if (["reels", "automations", "overview"].includes(state.view)) renderMain();
}

// ---------- shell ----------
const NAV = [
  ["overview", "Overview", "Home"],
  ["automations", "Auto-DMs", "Auto-DMs"],
  ["reels", "Reels & posts", "Reels"],
  ["activity", "Activity", "Activity"],
  ["accounts", "Accounts", ""], // on phones: opened from the account menu
  ["settings", "Settings", "Settings"],
];

const isDark = () => document.documentElement.dataset.theme === "dark";
const COLORS = () => (isDark() ? { comments: "#338ced", delivered: "#e24d8b", quiet: "#8d8896" } : { comments: "#257de0", delivered: "#d6245f", quiet: "#8a8590" });

function render() {
  if (!state.authed) return renderLogin();
  if (!state.data) {
    $app.innerHTML = `<div class="boot" role="status">Loading your dashboard…</div>`;
    return;
  }
  const themeLabel = isDark() ? "Use light mode" : "Use dark mode";
  $app.innerHTML = `
    <div class="shell">
      <nav class="sidebar" aria-label="Main">${sidebarHtml()}</nav>
      <div class="content">
        <header class="topbar">
          <div class="only-phone">${switcherHtml("sw-top")}</div>
          <button class="searchbar" data-act="palette" aria-label="Search">${icon("search", 16)}<span>Search or jump to…</span><kbd>${/Mac/.test(navigator.platform) ? "⌘" : "Ctrl"} K</kbd></button>
          <span class="grow"></span>
          <span id="status-pill">${statusPill()}</span>
          <button class="btn ghost icon-btn" data-act="theme" aria-label="${themeLabel}" title="${themeLabel}">${icon(isDark() ? "sun" : "moon")}</button>
        </header>
        <main class="main" id="main"></main>
      </div>
      <nav class="tabbar" aria-label="Main">
        ${NAV.filter((n) => n[2]).map(([id, , short]) => `<button class="tab" data-act="nav" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ""}>${icon(id, 22)}<span>${short}</span></button>`).join("")}
      </nav>
    </div>
    <div id="editor-root"></div>`;
  renderMain();
  renderEditor();
}

function statusPill() {
  if (!state.accountId) return "";
  const [tone, label] = !state.data.account?.ok ? ["bad", "Not connected"] : state.data.settings.paused ? ["warn", "Paused"] : ["ok", "Running"];
  return `<span class="badge ${tone}"><span class="dot"></span>${label}</span>`;
}

function sidebarHtml() {
  const count = { automations: automations().length, accounts: accounts().length };
  const item = (id) => {
    const label = NAV.find((n) => n[0] === id)[1];
    return `<button class="nav-item" data-act="nav" data-view="${id}" ${state.view === id ? 'aria-current="page"' : ""}>
      ${icon(id)}${label}${id in count ? `<span class="count">${count[id]}</span>` : ""}</button>`;
  };
  return `
    <div class="brand">${BRAND_MARK}InstaDM</div>
    ${switcherHtml("sw-side")}
    ${["overview", "automations", "reels", "activity"].map(item).join("")}
    <div class="nav-gap"></div>
    ${["accounts", "settings"].map(item).join("")}`;
}

function renderMain() {
  const main = document.getElementById("main");
  if (!main) return;
  const views = { overview: overviewHtml, automations: automationsHtml, reels: reelsHtml, activity: activityHtml, accounts: accountsHtml, settings: settingsHtml };
  const needsAccount = !state.accountId && !["accounts", "settings"].includes(state.view);
  main.innerHTML = storageBanner() + (needsAccount
    ? `<div class="empty"><h3>Add your first Instagram account</h3><p>Then you can set up auto-DMs for its reels.</p><button class="btn primary" data-act="nav" data-view="accounts">${icon("plus", 16)}Add account</button></div>`
    : views[state.view]());
  const chart = document.getElementById("trend");
  if (chart) {
    const { dates, cur } = rangeStats();
    const c = COLORS();
    lineChart(chart, { dates, label: "Comments and links delivered per day", series: [{ name: "Comments", color: c.comments, values: cur.comments }, { name: "Links delivered", color: c.delivered, values: cur.delivered }] });
  }
}

function storageBanner() {
  if (state.data.status.storage) return "";
  return `
    <div class="banner warn" role="note">${icon("alert")}
      <div>
        <b>Changes won't be saved yet</b>
        Connect free storage: Vercel → your project → <b>Storage</b> → <b>Upstash (Redis)</b> → connect → redeploy.
        Until then the bot uses the rules in <span class="mono">config.js</span>.
      </div>
    </div>`;
}

function pageHead(title, sub, actions = "") {
  return `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${actions ? `<div class="page-actions">${actions}</div>` : ""}</div>`;
}

const newBtn = (label = "New auto-DM") => `<button class="btn primary" data-act="new">${icon("plus", 16)}${label}</button>`;

// ---------- overview ----------
const FIELDS = ["comments", "openers", "followPrompts", "delivered"];
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

// Per-day values for the chosen range, totals, the period before it, and per auto-DM.
function rangeStats() {
  const { daily = {}, today } = state.data;
  const n = state.range;
  const dates = Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
  const day = (d, f) => Object.values(daily[d] ?? {}).reduce((sum, x) => sum + (x[f] ?? 0), 0);
  const total = (ds, f) => ds.reduce((sum, d) => sum + day(d, f), 0);
  const before = dates.map((d) => addDays(d, -n));
  const byAuto = {};
  for (const d of dates) for (const [id, x] of Object.entries(daily[d] ?? {})) for (const f of FIELDS) (byAuto[id] ??= {})[f] = (byAuto[id][f] ?? 0) + (x[f] ?? 0);
  const each = (fn) => Object.fromEntries(FIELDS.map((f) => [f, fn(f)]));
  return { dates, byAuto, cur: each((f) => dates.map((d) => day(d, f))), total: each((f) => total(dates, f)), prev: each((f) => total(before, f)) };
}

function kpi(label, f, r, color) {
  const now = r.total[f];
  const was = r.prev[f];
  const pct = was ? Math.round(((now - was) / was) * 100) : null;
  const delta = pct === null ? "" : `<span class="delta ${pct > 0 ? "up" : pct < 0 ? "down" : ""}">${pct > 0 ? "▲" : pct < 0 ? "▼" : ""} ${Math.abs(pct)}%</span> `;
  return `<div class="kpi"><div class="label">${label}</div><div class="value">${fmtNum(now)}</div>
    <div class="hint">${delta}${was ? `vs ${fmtNum(was)} before` : `last ${state.range} days`}</div>${sparkline(r.cur[f], color)}</div>`;
}

function overviewHtml() {
  const list = automations();
  const acc = state.data.account;
  const s = state.data.status;
  const c = COLORS();
  const r = rangeStats();
  const quiet = !r.total.comments && !r.total.delivered;
  const active = list.filter((a) => a.enabled).length;
  const checks = [
    [acc?.ok, acc?.ok ? "Instagram connected" : "Instagram not connected", acc?.ok ? `${plural(acc.followers_count ?? 0, "follower")} · ${plural(acc.media_count ?? 0, "post")}` : "Update the token in Accounts"],
    [s.appSecret && s.verifyToken, "Webhook secured", "Only real Instagram events are accepted"],
    [active > 0, "Auto-DMs on", active ? `${active} of ${list.length} switched on` : "Switch one on to start"],
    [!state.data.settings.paused, state.data.settings.paused ? "Bot paused" : "Bot running", state.data.settings.paused ? "Turn it back on in Settings" : "Replying to comments"],
  ];
  const top = list.map((a) => ({ a, n: r.byAuto[a.id] ?? {} })).sort((x, y) => (y.n.comments ?? 0) - (x.n.comments ?? 0) || (y.a.enabled ? 1 : 0) - (x.a.enabled ? 1 : 0)).slice(0, 5);
  const missed = state.media.filter((m) => m.comments > 0 && !autosForMedia(m.id).some((a) => a.enabled)).sort((x, y) => y.comments - x.comments).slice(0, 4);
  const range = `<div class="segmented" role="group" aria-label="Date range">${[7, 30, 90].map((n) => `<button data-act="range" data-v="${n}" aria-pressed="${state.range === n}">${n} days</button>`).join("")}</div>`;
  return `
    ${pageHead("Overview", acc?.ok ? `How @${esc(acc.username)} is doing.` : "How your auto-DMs are doing.", range + newBtn())}
    ${acc?.ok ? "" : `<div class="banner bad" role="alert">${icon("alert")}<div class="grow"><b>Instagram isn't connected, so no DMs are being sent</b>${esc(acc?.error ?? "Unknown error")}</div>
      <button class="btn sm" data-act="nav" data-view="accounts">Fix in Accounts</button></div>`}
    ${list.length ? "" : `
      <section class="card start">
        <div><h2>Set up your first auto-DM</h2>
          <p class="muted">Pick a reel, choose the word people should comment, and add the links they get.</p></div>
        <button class="btn primary" data-act="nav" data-view="reels">${icon("reels", 16)}Choose a reel</button>
      </section>`}
    <section class="card kpis" aria-label="Totals for the last ${state.range} days">
      ${kpi("Keyword comments", "comments", r, c.comments)}
      ${kpi("Opening DMs sent", "openers", r, c.quiet)}
      ${kpi("Asked to follow", "followPrompts", r, c.quiet)}
      ${kpi("Links delivered", "delivered", r, c.delivered)}
    </section>
    <div class="dash">
      <section class="card">
        <div class="card-head"><h2>Comments and deliveries</h2>
          <div class="legend"><span><i style="background:${c.comments}"></i>Comments</span><span><i style="background:${c.delivered}"></i>Links delivered</span></div></div>
        ${quiet
          ? `<div class="empty"><h3>Nothing in the last ${state.range} days</h3><p>When someone comments a keyword on your reels, it shows up here.</p></div>`
          : `<div class="chart" id="trend"></div>
             <details class="more chart-table"><summary>Show as a table</summary><div class="table-wrap"><table><thead><tr><th>Day</th><th>Comments</th><th>Links delivered</th></tr></thead><tbody>
             ${r.dates.map((d, i) => [d, r.cur.comments[i], r.cur.delivered[i]]).filter((x) => x[1] || x[2]).reverse().map((x) => `<tr><td>${new Date(x[0] + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })}</td><td>${x[1]}</td><td>${x[2]}</td></tr>`).join("")}</tbody></table></div></details>`}
      </section>
      <section class="card">
        <div class="card-head"><h2>Health</h2></div>
        <ul class="checklist card-pad">${checks.map(([ok, title, sub]) => connRow(ok, title, sub)).join("")}</ul>
      </section>
      <section class="card">
        <div class="card-head"><h2>Top auto-DMs</h2><button class="btn ghost sm" data-act="nav" data-view="automations">See all</button></div>
        ${top.length ? `<div class="top-list">${top.map(({ a, n }) => `
          <button class="top-row" data-act="edit" data-id="${a.id}">
            <span class="state ${a.enabled ? "on" : ""}" title="${a.enabled ? "On" : "Off"}"></span>
            <span class="top-name"><b>${esc(a.name)}</b><span class="muted small">${a.trigger.keywords.length ? esc(a.trigger.keywords.slice(0, 3).join(", ")) : "Any comment"} · ${scopeSummary(a)}${a.enabled ? "" : " · off"}</span></span>
            <span class="num"><b>${fmtNum(n.comments)}</b><span>comments</span></span><span class="num"><b>${fmtNum(n.delivered)}</b><span>delivered</span></span>
          </button>`).join("")}</div>` : `<div class="empty small">Your auto-DMs will be ranked here.</div>`}
      </section>
      <section class="card">
        <div class="card-head"><h2>Recent activity</h2><button class="btn ghost sm" data-act="nav" data-view="activity">See all</button></div>
        ${state.data.activity.length ? feedHtml(state.data.activity.slice(0, 5), true) : `<div class="empty small">Nothing yet.</div>`}
      </section>
    </div>
    ${missed.length ? `
      <section class="card">
        <div class="card-head"><div><h2>Reels missing an auto-DM</h2><div class="muted small">Your most commented reels that don't send anything yet</div></div></div>
        <div class="missed">${missed.map((m) => `
          <button class="missed-item" data-act="new-for" data-media="${m.id}">
            <span class="th" style="${m.thumb ? `background-image:url('${esc(m.thumb)}')` : ""}"></span>
            <span><b>${esc(captionShort(m, 44))}</b><span class="muted small">${plural(m.comments, "comment")}</span><span class="add">${icon("plus", 14)}Add auto-DM</span></span>
          </button>`).join("")}</div>
      </section>` : ""}`;
}

// ---------- automations ----------
const AUTO_SORT = {
  newest: ["Newest first", (x, y) => (y.createdAt ?? "").localeCompare(x.createdAt ?? "")],
  comments: ["Most comments", (x, y) => statOf(y.id, "comments") - statOf(x.id, "comments")],
  delivered: ["Most delivered", (x, y) => statOf(y.id, "delivered") - statOf(x.id, "delivered")],
  name: ["Name", (x, y) => x.name.localeCompare(y.name)],
};
function automationsHtml() {
  const q = state.autoFilter.toLowerCase().trim();
  const all = automations();
  const on = all.filter((a) => a.enabled).length;
  const list = all
    .filter((a) => !q || a.name.toLowerCase().includes(q) || a.trigger.keywords.some((k) => k.includes(q)))
    .filter((a) => state.autoStatus === "all" || a.enabled === (state.autoStatus === "on"))
    .sort(AUTO_SORT[state.autoSort][1]);
  const seg = (v, label, n) => `<button data-act="auto-status" data-v="${v}" aria-pressed="${state.autoStatus === v}">${label} <span class="seg-n">${n}</span></button>`;
  return `
    ${pageHead("Auto-DMs", "Each one watches some reels, waits for a keyword, and DMs the links you choose.", newBtn())}
    ${all.length ? `<div class="toolbar">
      <div class="segmented" role="group" aria-label="Status">${seg("all", "All", all.length)}${seg("on", "On", on)}${seg("off", "Off", all.length - on)}</div>
      <label class="search">${icon("search", 16)}<span class="sr-only">Search auto-DMs</span>
        <input type="search" placeholder="Search by name or keyword" data-act="filter" value="${esc(state.autoFilter)}"></label>
      <label class="sort"><span class="sr-only">Sort by</span><select data-act="auto-sort">${Object.entries(AUTO_SORT).map(([k, [l]]) => `<option value="${k}" ${state.autoSort === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    </div>` : ""}
    <section class="card">
      ${
        list.length
          ? `<div class="auto-list"><div class="auto-row auto-cols" aria-hidden="true"><span>On</span><span>Auto-DM</span><span>All time</span><span></span></div>${list.map(autoRowHtml).join("")}</div>`
          : all.length
            ? `<div class="empty"><h3>No matches</h3><p>Try another word, or show all auto-DMs.</p></div>`
            : `<div class="empty"><h3>No auto-DMs yet</h3><p>Pick a reel and choose what people get when they comment on it.</p>
               <button class="btn primary" data-act="nav" data-view="reels">${icon("reels", 16)}Choose a reel</button></div>`
      }
    </section>`;
}

function scopeSummary(a) {
  if (a.scope === "all") return a.excludeMediaIds.length ? `All posts except ${a.excludeMediaIds.length}` : "All posts & reels";
  return a.mediaIds.length === 1 ? "1 reel" : `${a.mediaIds.length} reels`;
}

function thumbsHtml(ids) {
  const shown = ids.slice(0, 3);
  if (!shown.length) return "";
  return `<span class="thumbs" aria-hidden="true">${shown
    .map((id) => {
      const m = mediaById(id);
      return m?.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy">` : `<span class="ph"></span>`;
    })
    .join("")}</span>`;
}

function autoRowHtml(a) {
  const trig =
    a.trigger.anyComment && !a.trigger.keywords.length
      ? `<span class="badge">Any comment</span>`
      : a.trigger.keywords.slice(0, 3).map((k) => `<span class="badge accent">“${esc(k)}”</span>`).join("") +
        (a.trigger.keywords.length > 3 ? `<span class="badge">+${a.trigger.keywords.length - 3}</span>` : "");
  return `
    <div class="auto-row ${a.enabled ? "" : "off"}">
      <label class="switch" title="${a.enabled ? "On" : "Off"}">
        <input type="checkbox" data-act="toggle" data-id="${a.id}" ${a.enabled ? "checked" : ""} aria-label="${esc(a.name)} is ${a.enabled ? "on" : "off"}">
        <span class="track"></span>
      </label>
      <div class="auto-main" data-act="edit" data-id="${a.id}">
        <h3>${esc(a.name)}</h3>
        <div class="meta">
          <span class="badge">${thumbsHtml(a.scope === "media" ? a.mediaIds : [])}${scopeSummary(a)}</span>
          ${trig}
          ${a.requireFollow ? `<span class="badge warn">Followers only</span>` : ""}
          <span class="badge">${a.delivery.resources.length ? plural(a.delivery.resources.length, "link") : "Message only"}</span>
        </div>
      </div>
      <div class="nums">
        <div><b>${fmtNum(statOf(a.id, "comments"))}</b>comments</div>
        <div><b>${fmtNum(statOf(a.id, "delivered"))}</b>delivered</div>
      </div>
      <div class="auto-actions">
        <button class="btn sm" data-act="edit" data-id="${a.id}">Edit</button>
        <button class="btn ghost sm icon-btn" data-act="duplicate" data-id="${a.id}" title="Duplicate" aria-label="Duplicate ${esc(a.name)}">${icon("copy", 16)}</button>
        ${accounts().length > 1 ? `<button class="btn ghost sm icon-btn" data-act="copy-to" data-id="${a.id}" title="Copy to another account" aria-label="Copy ${esc(a.name)} to another account">${icon("accounts", 16)}</button>` : ""}
        <button class="btn ghost sm icon-btn danger" data-act="delete" data-id="${a.id}" title="Delete" aria-label="Delete ${esc(a.name)}">${icon("trash", 16)}</button>
      </div>
    </div>`;
}

// ---------- reels ----------
function filteredReels() {
  const q = state.reelSearch.toLowerCase().trim();
  return state.media.filter((m) => {
    if (q && !(m.caption ?? "").toLowerCase().includes(q)) return false;
    const has = autosForMedia(m.id).some((a) => a.enabled);
    if (state.reelFilter === "with") return has;
    if (state.reelFilter === "without") return !has;
    return true;
  });
}

function reelsHtml() {
  const head = pageHead("Reels & posts", "Tap a reel to set what people get when they comment on it. Reels without an auto-DM are left alone.",
    `<button class="btn" data-act="reload-media">${icon("refresh", 16)}Refresh</button>`);
  if (state.mediaState === "error") return head + `<div class="banner bad">${icon("alert")}<div><b>Couldn't load your posts</b>${esc(state.mediaError)}</div></div>`;
  if (!state.media.length && state.mediaState !== "done") return head + `<div class="empty">Loading your reels…</div>`;
  if (!state.media.length) return head + `<div class="empty"><h3>No posts yet</h3><p>Post a reel on Instagram, then tap Refresh.</p></div>`;
  const list = filteredReels();
  const seg = (v, label) => `<button data-act="reel-filter" data-v="${v}" aria-pressed="${state.reelFilter === v}">${label}</button>`;
  return `${head}
    <div class="toolbar">
      <label class="search">${icon("search", 16)}<span class="sr-only">Search captions</span>
        <input type="search" placeholder="Search captions" data-act="reel-search" value="${esc(state.reelSearch)}"></label>
      <div class="segmented" role="group" aria-label="Filter reels">${seg("all", "All")}${seg("with", "With auto-DM")}${seg("without", "Without")}</div>
    </div>
    ${list.length ? `<div class="reel-grid">${list.map(reelCardHtml).join("")}</div>` : `<div class="empty">No reels match.</div>`}
    ${state.mediaAfter ? `<div class="row" style="justify-content:center;margin-top:20px"><button class="btn" data-act="more-media" ${state.mediaState === "loading" ? "disabled" : ""}>${state.mediaState === "loading" ? "Loading…" : "Load older posts"}</button></div>` : ""}`;
}

function reelCardHtml(m) {
  const autos = autosForMedia(m.id);
  const own = autos.find((a) => a.scope === "media");
  const active = autos.find((a) => a.enabled);
  const status = !autos.length
    ? `<span class="badge">No auto-DM</span>`
    : active
      ? `<span class="badge ok"><span class="dot"></span>${esc(active.name)}</span>`
      : `<span class="badge warn">${esc(autos[0].name)} · off</span>`;
  const act = own ? `data-act="edit" data-id="${own.id}"` : `data-act="new-for" data-media="${m.id}"`;
  return `
    <article class="card reel">
      <button class="media" ${act} style="${m.thumb ? `background-image:url('${esc(m.thumb)}')` : ""}" aria-label="${own ? "Edit auto-DM for" : "Add auto-DM to"}: ${esc(captionShort(m, 60))}">
        <span class="type">${mediaTypeLabel(m.type)}</span>
        <span class="status">${status}</span>
      </button>
      <div class="body">
        <div class="cap">${esc(captionShort(m, 120))}</div>
        <div class="muted small">${timeAgo(m.timestamp)} · ${plural(m.comments, "comment")}</div>
        <div class="foot">
          ${own
            ? `<button class="btn sm" ${act}>Edit auto-DM</button>`
            : `<button class="btn sm primary" ${act}>${icon("plus", 15)}Add auto-DM</button>`}
          <a class="btn ghost sm" href="${esc(m.permalink)}" target="_blank" rel="noopener">${icon("external", 15)}<span>Open</span></a>
        </div>
      </div>
    </article>`;
}

// ---------- activity ----------
const FEED = {
  opener: ["send", "Sent the opening DM to", "", "Couldn't send the opening DM to"],
  follow_prompt: ["userplus", "Asked to follow:", "warn", "Couldn't ask to follow:"],
  delivered: ["link", "Delivered links to", "ok", "Couldn't deliver links to"],
  claude_edit: ["automations", "Claude saved the auto-DM", "", "Claude couldn't save"],
  claude_delete: ["trash", "Claude deleted the auto-DM", "warn", "Claude couldn't delete"],
  claude_reply: ["reply", "Claude replied to a comment", "", "Claude couldn't reply to a comment"],
  claude_dm: ["send", "Claude sent a DM", "", "Claude couldn't send a DM"],
  public_reply: ["reply", "Replied publicly to", "", "Couldn't reply publicly to"],
};

function feedHtml(rows, compact = false) {
  return `<ul class="feed">${rows
    .map((e) => {
      const [ic, label, tone, failLabel] = FEED[e.type] ?? ["send", e.type, "", `Failed: ${e.type}`];
      const failed = e.ok === false;
      return `<li class="feed-item">
        <span class="feed-ic ${failed ? "bad" : tone}">${icon(failed ? "alert" : ic, 15)}</span>
        <div class="feed-body">
          <div>${esc(failed ? failLabel : label)} <b>${e.type.startsWith("claude_") ? "" : e.user ? "@" + esc(e.user) : "someone"}</b></div>
          <div class="muted small">${esc(e.automation ?? "")}${e.text && !compact ? ` · commented “${esc(e.text)}”` : ""}</div>
          ${failed ? `<div class="feed-err">${esc(e.error ?? "Unknown error")}</div>` : ""}
        </div>
        <time class="muted small" datetime="${esc(e.t)}" title="${esc(new Date(e.t).toLocaleString())}">${timeAgo(e.t)}</time>
      </li>`;
    })
    .join("")}</ul>`;
}

const ACT_FILTERS = {
  all: ["All", () => true],
  delivered: ["Delivered", (e) => e.type === "delivered" && e.ok],
  follow: ["Asked to follow", (e) => e.type === "follow_prompt" && e.ok],
  failed: ["Failed", (e) => e.ok === false],
  claude: ["Claude", (e) => e.type.startsWith("claude_")],
};
function activityHtml() {
  const all = state.data.activity;
  const q = state.actSearch.toLowerCase().trim().replace(/^@/, "");
  const rows = all.filter(ACT_FILTERS[state.actFilter][1]).filter((e) => !q || [e.user, e.automation, e.text].some((x) => (x ?? "").toLowerCase().includes(q)));
  const days = new Map();
  for (const e of rows) {
    const k = new Date(e.t).toDateString();
    days.set(k, [...(days.get(k) ?? []), e]);
  }
  const dayName = (k) => (k === new Date().toDateString() ? "Today" : k === new Date(Date.now() - 86400_000).toDateString() ? "Yesterday" : new Date(k).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }));
  return `
    ${pageHead("Activity", "What the bot did, most recent first. If something failed, Instagram's reason is shown.",
      `<button class="btn" data-act="refresh">${icon("refresh", 16)}Refresh</button>${all.length ? `<button class="btn ghost danger" data-act="clear-activity">Clear</button>` : ""}`)}
    ${all.length ? `<div class="toolbar">
      <div class="segmented" role="group" aria-label="Show">${Object.entries(ACT_FILTERS).map(([k, [l, f]]) => `<button data-act="act-filter" data-v="${k}" aria-pressed="${state.actFilter === k}">${l} <span class="seg-n">${all.filter(f).length}</span></button>`).join("")}</div>
      <label class="search">${icon("search", 16)}<span class="sr-only">Search activity</span><input type="search" placeholder="Search a person or auto-DM" data-act="act-search" value="${esc(state.actSearch)}"></label>
    </div>` : ""}
    ${rows.length
      ? [...days].map(([k, list]) => `<h2 class="day">${dayName(k)}</h2><section class="card">${feedHtml(list)}</section>`).join("")
      : `<section class="card"><div class="empty">${all.length ? `<h3>No matches</h3><p>Nothing recent fits this filter.</p>` : `<h3>No activity yet</h3><p>Comment your keyword on a reel from a second account to try it out.</p>`}</div></section>`}`;
}

// ---------- search / jump to (Ctrl+K) ----------
function openPalette() {
  if (state.editor || !state.data || document.querySelector(".palette")) return;
  const run = (fn) => () => { close(); fn(); };
  const items = [
    ...NAV.map(([id, label]) => ({ icon: id, label, kind: "Page", go: run(() => go(id)) })),
    ...(state.accountId ? [{ icon: "plus", label: "New auto-DM", kind: "Action", go: run(() => openEditor(blankAutomation(), true)) }] : []),
    { icon: isDark() ? "sun" : "moon", label: isDark() ? "Use light mode" : "Use dark mode", kind: "Action", go: run(toggleTheme) },
    ...automations().map((a) => ({ icon: "automations", label: a.name, more: a.trigger.keywords.join(" "), kind: "Auto-DM", go: run(() => openEditor(clone(a), false)) })),
    ...accounts().filter((a) => a.id !== state.accountId).map((a) => ({ icon: "accounts", label: `Switch to ${accLabel(a)}`, kind: "Account", go: run(() => switchAccount(a.id)) })),
    ...state.media.map((m) => ({ icon: "reels", label: captionShort(m, 70), more: m.caption, kind: "Reel", go: run(() => {
      const own = autosForMedia(m.id).find((a) => a.scope === "media");
      openEditor(own ? clone(own) : blankAutomation([m.id]), !own);
    }) })),
  ];
  const root = document.getElementById("dialog-root");
  const prev = document.activeElement;
  let shown = [];
  let sel = 0;
  root.innerHTML = `<div class="dialog-backdrop top"><div class="palette" role="dialog" aria-modal="true" aria-label="Search">
    <label class="search">${icon("search", 18)}<input type="text" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-label="Search pages, auto-DMs, reels and accounts" placeholder="Search pages, auto-DMs, reels, accounts" autocomplete="off"></label>
    <ul id="pal-list" role="listbox" aria-label="Results"></ul></div></div>`;
  const input = root.querySelector("input");
  const ul = root.querySelector("ul");
  const mark = () => {
    [...ul.children].forEach((li, i) => li.setAttribute("aria-selected", i === sel));
    input.setAttribute("aria-activedescendant", shown.length ? `pal-${sel}` : "");
    ul.children[sel]?.scrollIntoView({ block: "nearest" });
  };
  const draw = () => {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    shown = items.filter((x) => words.every((w) => `${x.label} ${x.more ?? ""} ${x.kind}`.toLowerCase().includes(w))).slice(0, 40);
    sel = 0;
    ul.innerHTML = shown.length
      ? shown.map((x, i) => `<li role="option" id="pal-${i}" data-i="${i}">${icon(x.icon, 17)}<span>${esc(x.label)}</span><small>${x.kind}</small></li>`).join("")
      : `<li class="none">Nothing found</li>`;
    mark();
  };
  function close() {
    root.innerHTML = "";
    root.onclick = null;
    prev?.focus?.();
  }
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key === "Escape") close();
    else if (e.key === "Enter") shown[sel]?.go();
    else if (e.key === "Tab") return e.preventDefault();
    else if (e.key.startsWith("Arrow") && shown.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
      mark();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  root.onclick = (e) => {
    const li = e.target.closest("[data-i]");
    if (li) shown[li.dataset.i].go();
    else if (e.target.classList.contains("dialog-backdrop")) close();
  };
  draw();
  input.focus();
}

function toggleTheme() {
  const t = isDark() ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  localStorage.setItem("instadm_theme", t);
  render();
}

// ---------- accounts page ----------
function accountsHtml() {
  const head = pageHead("Accounts", "Every Instagram account you manage. Each has its own reels, auto-DMs and activity. Numbers are for the last 30 days.");
  if (!state.acc) return head + `<div class="empty">Loading accounts…</div>`;
  const { accounts: list, unknown, claude } = state.acc;
  const url = location.origin + "/api/mcp";
  const cmd = `claude mcp add --transport http --scope user instadm ${url} --header "Authorization: Bearer ${state.newKey}"`;
  return `${head}
    <div class="stack" style="max-width:820px">
      ${unknown.length ? `<div class="banner warn" style="margin:0">${icon("alert")}<div><b>Instagram is sending events for an account that isn't here</b>
        Account ID ${unknown.map((u) => `<span class="mono">${esc(u.id)}</span> (${timeAgo(u.lastSeen)})`).join(", ")}. Add it below, or check that you entered the right ID.</div></div>` : ""}
      <section class="card">
        ${list.length ? list.map((a) => `
          <div class="acct-row">
            ${avatar(a, 40)}
            <div class="acct-main"><h3>${esc(accLabel(a))}</h3>
              <div class="muted small">${a.active} of ${plural(a.total, "auto-DM")} on${a.paused ? " · paused" : ""}</div>
              ${a.hasToken ? "" : `<div class="feed-err">Needs a new access token</div>`}</div>
            <div class="acct-nums" title="Last 30 days"><span class="num"><b>${fmtNum(a.month.comments)}</b><span>comments</span></span><span class="num"><b>${fmtNum(a.month.delivered)}</b><span>delivered</span></span></div>
            <div class="row acct-actions">
              ${a.id === state.accountId ? `<span class="badge ok">Managing now</span>` : `<button class="btn sm" data-act="manage" data-id="${esc(a.id)}">Manage</button>`}
              <button class="btn ghost sm" data-act="new-token" data-id="${esc(a.id)}">Update token</button>
              ${a.addedAt ? `<button class="btn ghost sm danger" data-act="remove-account" data-id="${esc(a.id)}">Remove</button>` : ""}
            </div>
          </div>`).join("") : `<div class="empty">No accounts yet. Add one below.</div>`}
      </section>
      <form class="card card-pad stack" id="account-form" method="post">
        <div><h2>Add an account</h2><div class="muted small">To update a token, paste the new one here. The account is recognised automatically.</div></div>
        <label class="field"><span>Access token</span><input type="password" name="token" autocomplete="off" required placeholder="IGAA… or EAA…"></label>
        <label class="field"><span>Account ID <span class="help">the long number under the username in Meta's token window</span></span>
          <input type="text" name="accountId" inputmode="numeric" autocomplete="off" placeholder="1784…"></label>
        <p class="errors" id="account-error" role="alert" hidden style="padding-left:14px"></p>
        <details class="more"><summary>Where do I get the token?</summary>
          <ol class="steps">
            <li>The account must be a Professional (Creator or Business) account.</li>
            <li>In your Meta app, add it under <b>App roles → Instagram Tester</b>. Its owner accepts the invite in Instagram → Settings → Website permissions.</li>
            <li>On the Instagram <b>API setup</b> page, choose <b>Add account</b>, log in as that account and allow everything.</li>
            <li>Choose <b>Generate token</b>, then paste the token and the number here.</li>
          </ol></details>
        <div><button class="btn primary" type="submit">${icon("plus", 16)}Save account</button></div>
      </form>
      <section class="card card-pad stack">
        <div><h2>Claude Code</h2><div class="muted small">Let Claude Code set up auto-DMs, messages and links, reply to comments and send DMs, on every account here. It never sees your Instagram tokens.</div></div>
        ${state.newKey ? `<div class="field"><span>Run this once in a terminal <span class="help">shown only now</span></span>
            <textarea readonly rows="4" class="mono" aria-label="Setup command">${esc(cmd)}</textarea></div>
            <div><button class="btn primary" data-act="copy" data-text="${esc(cmd)}">${icon("copy", 16)}Copy command</button></div>
            <p class="muted small" style="margin:0">Then start a new Claude Code session and ask, for example, “list my InstaDM accounts”. Keep the key private: anyone who has it can act on these accounts.</p>`
          : claude.active ? `<div><span class="badge ok"><span class="dot"></span>Access is on</span> <span class="muted small">${claude.lastUsed ? `Last used ${timeAgo(claude.lastUsed)}` : "Not used yet"}</span></div>` : ""}
        <div class="row">
          <button class="btn ${claude.active ? "" : "primary"}" data-act="claude-key">${claude.active ? "Make a new key" : "Give Claude Code access"}</button>
          ${claude.active ? `<button class="btn ghost danger" data-act="claude-revoke">Turn off access</button>` : ""}
        </div>
      </section>
    </div>`;
}

// Choose other accounts to copy an auto-DM to. Resolves to a list of IDs, or null.
function askAccounts(a) {
  return new Promise((resolve) => {
    const root = document.getElementById("dialog-root");
    root.innerHTML = `<div class="dialog-backdrop"><form class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-t">
      <h3 id="dlg-t">Copy “${esc(a.name)}” to…</h3>
      <p>Copies start switched off. Open each one to choose that account's reels, then turn it on.</p>
      <div class="stack" style="gap:10px;margin-top:14px;max-height:45vh;overflow:auto">${accounts().filter((x) => x.id !== state.accountId).map((x) => `
        <label class="check"><input type="checkbox" name="to" value="${esc(x.id)}"><span>${esc(accLabel(x))}</span></label>`).join("")}</div>
      <div class="dialog-actions"><button class="btn" type="button" data-dlg="0">Cancel</button><button class="btn primary" type="submit">Copy</button></div>
    </form></div>`;
    const form = root.querySelector("form");
    const done = (v) => {
      root.innerHTML = "";
      root.onclick = null;
      document.removeEventListener("keydown", onKey, true);
      resolve(v);
    };
    const onKey = (e) => e.key === "Escape" && done(null);
    document.addEventListener("keydown", onKey, true);
    root.onclick = (e) => {
      if (e.target.closest("[data-dlg]") || e.target.classList.contains("dialog-backdrop")) done(null);
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const to = new FormData(form).getAll("to");
      if (to.length) done(to);
    };
    form.querySelector("input")?.focus();
  });
}

// ---------- settings ----------
function settingsHtml() {
  const st = state.data.settings;
  const s = state.data.status;
  const webhook = location.origin + "/api/webhook";
  return `
    ${pageHead("Settings", "Switches for " + (currentAccount() ? esc(accLabel(currentAccount())) : "this account") + ", and your connection status.")}
    <div class="stack" style="max-width:760px">
      <section class="card card-pad stack">
        <h2>Bot</h2>
        ${switchRow("paused", !st.paused, "Bot is running", "Turn off to pause every auto-DM on this account. Comments made while paused are ignored.", true)}
        ${switchRow("sendResourceIfFollowCheckFails", st.sendResourceIfFollowCheckFails, "Still send links if Instagram can't check follows", "Rarely, Instagram's follow check fails. On: send the links anyway. Off: ask them to follow again.")}
      </section>
      <section class="card card-pad stack">
        <h2>Connection</h2>
        <ul class="checklist">
          ${connRow(s.token, "Access token", s.token ? (s.tokenType === "facebook" ? "Unified login token (EAA…)" : "Instagram login token (IGAA…)") : "Missing: add it in Accounts")}
          ${connRow(s.appSecret, "App secret", s.appSecret ? "Webhooks are verified" : "APP_SECRET is missing, so webhooks are rejected")}
          ${connRow(s.verifyToken, "Verify token", s.verifyToken ? "Set" : "VERIFY_TOKEN is missing")}
          ${connRow(s.storage, "Storage", s.storage ? "Upstash Redis connected" : "Not connected: changes aren't saved", !s.storage)}
        </ul>
        <div class="field"><span>Webhook URL <span class="help">paste into Meta → Configure webhooks</span></span>
          <div class="row" style="flex-wrap:nowrap"><input type="text" readonly value="${esc(webhook)}" class="mono" aria-label="Webhook URL"><button class="btn" data-act="copy" data-text="${esc(webhook)}">${icon("copy", 16)}Copy</button></div>
        </div>
        <p class="muted small" style="margin:0">Access tokens expire about every 60 days. Make a new one in Meta, then paste it in <b>Accounts</b>.</p>
        <div><button class="btn" data-act="nav" data-view="accounts">Manage accounts</button></div>
      </section>
      <section class="card card-pad row">
        <div class="grow"><h2>Session</h2><div class="muted small">You stay logged in for 7 days on this device.</div></div>
        <button class="btn" data-act="logout">Log out</button>
      </section>
    </div>`;
}

function switchRow(key, checked, title, help, invert = false) {
  return `<div class="row" style="align-items:flex-start;flex-wrap:nowrap">
    <div class="grow"><b>${title}</b><div class="muted small">${help}</div></div>
    <label class="switch"><input type="checkbox" data-act="setting" data-key="${key}" ${invert ? 'data-invert="1"' : ""} ${checked ? "checked" : ""} aria-label="${esc(title)}"><span class="track"></span></label>
  </div>`;
}
const connRow = (ok, title, sub, warnOnly = false) =>
  `<li><span class="ic ${ok ? "ok" : warnOnly ? "warn" : "bad"}" aria-hidden="true">${ok ? "✓" : "!"}</span><div><b>${title}</b><div class="muted small">${sub}</div></div></li>`;

// ---------- login ----------
function renderLogin() {
  $app.innerHTML = `
    <div class="login">
      <form class="card" id="login-form" method="post">
        <span class="brand-mark" aria-hidden="true" style="width:44px;height:44px;border-radius:12px">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff"><path d="M3 5h18v11H10l-5 4v-4H3z"/></svg>
        </span>
        <h1>InstaDM</h1>
        <p class="muted" style="margin:0 0 18px">Log in to manage your reel auto-DMs.</p>
        ${
          state.passwordConfigured
            ? `<label class="field"><span>Password</span><input type="password" name="password" autocomplete="current-password" required autofocus></label>
               <p class="errors" id="login-error" role="alert" hidden style="margin-top:12px;padding-left:14px"></p>
               <button class="btn primary" style="width:100%;margin-top:16px;min-height:44px" type="submit">Log in</button>`
            : `<div class="banner warn" style="margin:0">${icon("alert")}<div><b>Set a dashboard password first</b>
               Add <span class="mono">DASHBOARD_PASSWORD</span> in Vercel → Settings → Environment Variables, then redeploy.</div></div>`
        }
      </form>
    </div>`;
}

// ---------- editor ----------
const FLOWS = [
  { id: "followers", title: "Followers only", desc: "They tap a button, then must follow you to get the links.", set: (d) => { d.requireFollow = true; d.opener.enabled = true; } },
  { id: "button", title: "Tap to get", desc: "They get a DM with a button. Tapping it sends the links.", set: (d) => { d.requireFollow = false; d.opener.enabled = true; } },
  { id: "instant", title: "Send instantly", desc: "The links go straight to their DMs, with no button.", set: (d) => { d.requireFollow = false; d.opener.enabled = false; } },
];
const flowOf = (d) => (d.requireFollow ? "followers" : d.opener.enabled ? "button" : "instant");

function blankAutomation(mediaIds = []) {
  const m = mediaIds.length === 1 ? mediaById(mediaIds[0]) : null;
  return {
    id: null,
    name: m ? captionShort(m, 36) : "",
    enabled: true,
    scope: "media",
    mediaIds,
    excludeMediaIds: [],
    trigger: { anyComment: false, keywords: ["link"], matchMode: "contains", dmKeywords: true },
    publicReplies: ["Sent you a DM! 📩", "Check your DMs 🙌", "Just sent it to you ✨"],
    opener: { enabled: true, text: "Hey {username}! 👋 Thanks for commenting. Tap below and I'll send it over.", button: "Send me the link" },
    requireFollow: true,
    followPrompt: { text: "Almost there! 🙌 This is just for my followers. Follow my account, then tap the button below.", button: "I followed ✅" },
    delivery: { message: "Here you go 🎉", resources: [{ title: "", url: "" }], style: "buttons" },
  };
}

function openEditor(draft, isNew) {
  if (!draft.delivery.resources.length) draft.delivery.resources.push({ title: "", url: "" });
  state.editor = { draft, isNew, errors: [], original: JSON.stringify(draft), tab: "form", pickerFilter: "", keywordInput: "" };
  renderEditor();
  if (state.mediaState === "idle") loadMedia();
  if (!isMobile()) document.querySelector("#editor-root [data-bind='name']")?.focus();
}

const isDirty = () => state.editor && JSON.stringify(state.editor.draft) !== state.editor.original;

async function requestCloseEditor() {
  if (isDirty() && !(await askConfirm({ title: "Discard changes?", body: "Your edits to this auto-DM haven't been saved.", confirmLabel: "Discard", danger: true }))) return;
  state.editor = null;
  renderEditor();
}

function counter(value, max) {
  const n = (value ?? "").length;
  return `<div class="counter ${n > max ? "over" : ""}">${n}/${max}</div>`;
}

function editorHtml() {
  const { draft: d, isNew, errors, tab } = state.editor;
  const flow = flowOf(d);
  let n = 0;
  const num = () => `<span class="n">${++n}</span>`;
  return `
  <div class="overlay" data-act="overlay">
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="ed-title">
      <div class="drawer-head">
        <button class="btn ghost icon-btn" data-act="close" aria-label="Close">${icon("x")}</button>
        <h2 id="ed-title" class="grow">${isNew ? "New auto-DM" : "Edit auto-DM"}</h2>
        <label class="switch"><input type="checkbox" data-bind="enabled" ${d.enabled ? "checked" : ""}><span class="track"></span><span class="small">${d.enabled ? "On" : "Off"}</span></label>
        <div class="segmented ed-tabs" role="tablist" aria-label="Editor view">
          <button role="tab" data-act="ed-tab" data-v="form" aria-pressed="${tab === "form"}" aria-selected="${tab === "form"}">Setup</button>
          <button role="tab" data-act="ed-tab" data-v="preview" aria-pressed="${tab === "preview"}" aria-selected="${tab === "preview"}">Preview</button>
        </div>
      </div>
      <div class="drawer-body tab-${tab}">
        <div class="stack">
          ${errors.length ? `<ul class="errors" role="alert">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}

          <section class="card section">
            <label class="field"><span>Name <span class="help">only you see this</span></span>
              <input type="text" data-bind="name" value="${esc(d.name)}" placeholder="e.g. Free Figma kit" maxlength="80"></label>
          </section>

          <section class="card section">
            <div class="section-title">${num()}<div><h3>Which reels?</h3><p>${d.scope === "media" ? `${d.mediaIds.length} selected. Tap to select.` : `Runs on every post. Tap a reel to skip it (${d.excludeMediaIds.length} skipped).`}</p></div></div>
            <div class="segmented" role="group" aria-label="Which reels">
              <button data-act="scope" data-v="media" aria-pressed="${d.scope === "media"}">Specific reels</button>
              <button data-act="scope" data-v="all" aria-pressed="${d.scope === "all"}">All posts</button>
            </div>
            ${pickerHtml()}
          </section>

          <section class="card section">
            <div class="section-title">${num()}<div><h3>What should they comment?</h3><p>Not case-sensitive. Press Enter after each word.</p></div></div>
            <div class="chips" data-act="focus-chips">
              ${d.trigger.keywords.map((k, i) => `<span class="chip">${esc(k)}<button data-act="rm-kw" data-i="${i}" aria-label="Remove ${esc(k)}">×</button></span>`).join("")}
              <input type="text" id="kw-input" data-act="kw-input" enterkeyhint="done" autocapitalize="off" value="${esc(state.editor.keywordInput)}" placeholder="${d.trigger.keywords.length ? "Add another…" : "e.g. link"}" aria-label="Add keyword">
            </div>
            <label class="check"><input type="checkbox" data-bind="trigger.anyComment" ${d.trigger.anyComment ? "checked" : ""}>
              <span><b>Reply to every comment</b><br><span class="muted small">Even if it doesn't contain a keyword.</span></span></label>
            <details class="more">
              <summary>More options</summary>
              <div class="stack">
                <label class="field"><span>How to match</span>
                  <select data-bind="trigger.matchMode">
                    <option value="contains" ${d.trigger.matchMode === "contains" ? "selected" : ""}>Comment contains the word (e.g. “links pls”)</option>
                    <option value="word" ${d.trigger.matchMode === "word" ? "selected" : ""}>Exact word only</option>
                  </select></label>
                <label class="check"><input type="checkbox" data-bind="trigger.dmKeywords" ${d.trigger.dmKeywords ? "checked" : ""}>
                  <span><b>Also works if they DM you the word</b><br><span class="muted small">Handy when people message instead of commenting.</span></span></label>
              </div>
            </details>
          </section>

          <section class="card section">
            <div class="section-title">${num()}<div><h3>How should it work?</h3><p>You can fine-tune the messages below.</p></div></div>
            <div class="flows" role="group" aria-label="Flow">
              ${FLOWS.map((f) => `<button class="flow" data-act="flow" data-v="${f.id}" aria-pressed="${flow === f.id}"><b>${f.title}</b><span>${f.desc}</span></button>`).join("")}
            </div>
          </section>

          <section class="card section">
            <div class="section-title">${num()}<div><h3>What do they get?</h3><p>Your message and links. Use {username} for their name.</p></div></div>
            <label class="field"><span>Message</span>
              <textarea data-bind="delivery.message" rows="2" placeholder="Here you go 🎉">${esc(d.delivery.message)}</textarea>${counter(d.delivery.message, LIMIT.text)}</label>
            <div class="field"><span>Links <span class="help">PDF, Drive, Notion, YouTube, your site…</span></span>
              <div class="stack" style="gap:8px">
                ${d.delivery.resources.map((r, i) => `
                  <div class="res-row">
                    <input type="text" data-bind="delivery.resources.${i}.title" value="${esc(r.title)}" placeholder="Button text, e.g. Get the kit" maxlength="80" aria-label="Link ${i + 1} title">
                    <input type="url" inputmode="url" autocapitalize="off" data-bind="delivery.resources.${i}.url" value="${esc(r.url)}" placeholder="https://…" aria-label="Link ${i + 1} address">
                    <button class="btn ghost icon-btn" data-act="rm-res" data-i="${i}" aria-label="Remove link ${i + 1}">${icon("x", 16)}</button>
                  </div>`).join("")}
                <div><button class="btn sm" data-act="add-res" ${d.delivery.resources.length >= LIMIT.resources ? "disabled" : ""}>${icon("plus", 15)}Add link</button></div>
              </div>
            </div>
            <details class="more">
              <summary>How links are shown</summary>
              <div class="stack">
                <div class="segmented" role="group" aria-label="Link style">
                  <button data-act="style" data-v="buttons" aria-pressed="${d.delivery.style === "buttons"}">Tappable buttons</button>
                  <button data-act="style" data-v="text" aria-pressed="${d.delivery.style === "text"}">Plain links</button>
                </div>
                <span class="help">Buttons work for up to 3 links (button text max 20 characters). With more, they're sent as plain links.</span>
              </div>
            </details>
          </section>

          ${flow !== "instant" ? `
          <section class="card section">
            <div class="section-title">${num()}<div><h3>Opening DM</h3><p>The first message, with a button they tap.</p></div></div>
            <label class="field"><span>Message</span>
              <textarea data-bind="opener.text" rows="3">${esc(d.opener.text)}</textarea>${counter(d.opener.text, LIMIT.text)}</label>
            <label class="field"><span>Button text</span>
              <input type="text" data-bind="opener.button" value="${esc(d.opener.button)}" placeholder="Send me the link">${counter(d.opener.button, LIMIT.button)}</label>
          </section>` : ""}

          ${flow === "followers" ? `
          <section class="card section">
            <div class="section-title">${num()}<div><h3>If they don't follow you yet</h3><p>Tapping the button checks again.</p></div></div>
            <label class="field"><span>Message</span>
              <textarea data-bind="followPrompt.text" rows="3">${esc(d.followPrompt.text)}</textarea>${counter(d.followPrompt.text, LIMIT.text)}</label>
            <label class="field"><span>Button text</span>
              <input type="text" data-bind="followPrompt.button" value="${esc(d.followPrompt.button)}">${counter(d.followPrompt.button, LIMIT.button)}</label>
          </section>` : ""}

          <section class="card section">
            <div class="section-title">${num()}<div><h3>Reply under the comment</h3><p>Optional. One per line; a random one is used so replies don't look spammy.</p></div></div>
            <textarea data-bind="publicRepliesText" rows="3" placeholder="Sent you a DM! 📩">${esc(d.publicReplies.join("\n"))}</textarea>
          </section>
        </div>
        <aside class="preview" aria-label="Preview">${previewHtml()}</aside>
      </div>
      <div class="drawer-foot">
        ${!isNew ? `<button class="btn ghost danger" data-act="delete" data-id="${d.id}">${icon("trash", 16)}<span>Delete</span></button><span class="grow"></span>` : ""}
        <button class="btn" data-act="close">Cancel</button>
        <button class="btn primary" data-act="save">${isNew ? "Create auto-DM" : "Save"}</button>
      </div>
    </div>
  </div>`;
}

function pickerHtml() {
  const ed = state.editor;
  if (state.mediaState === "error") return `<div class="banner bad" style="margin:0">${icon("alert")}<div><b>Couldn't load reels</b>${esc(state.mediaError)}</div></div>`;
  if (!state.media.length) return `<div class="muted small">${state.mediaState === "done" ? "No posts found." : "Loading your reels…"}</div>`;
  return `
    ${state.media.length > 9 ? `<label class="search">${icon("search", 16)}<span class="sr-only">Search reels</span>
      <input type="search" placeholder="Search reels by caption" data-act="picker-search" value="${esc(ed.pickerFilter)}"></label>` : ""}
    <div class="picker" id="picker-grid">${pickerGridHtml()}</div>
    ${state.mediaAfter ? `<div><button class="btn sm" data-act="more-media" ${state.mediaState === "loading" ? "disabled" : ""}>${state.mediaState === "loading" ? "Loading…" : "Load older posts"}</button></div>` : ""}`;
}

function pickerGridHtml() {
  const { draft: d, pickerFilter } = state.editor;
  const q = pickerFilter.toLowerCase().trim();
  const selected = d.scope === "media" ? d.mediaIds : d.excludeMediaIds;
  const items = state.media.filter((m) => !q || (m.caption ?? "").toLowerCase().includes(q) || selected.includes(m.id));
  if (!items.length) return `<div class="muted small" style="grid-column:1/-1">No reels match.</div>`;
  return items
    .map((m) => {
      const on = selected.includes(m.id);
      const other = automations().find((a) => a.id !== d.id && a.scope === "media" && a.mediaIds.includes(m.id));
      return `<button class="pick ${d.scope === "all" ? "excluded" : ""}" data-act="pick" data-media="${m.id}" aria-pressed="${on}" aria-label="${esc(captionShort(m, 60))}${other ? ` (used by ${esc(other.name)})` : ""}">
        <div class="img" style="${m.thumb ? `background-image:url('${esc(m.thumb)}')` : ""}"></div>
        <span class="tick" aria-hidden="true">${on ? (d.scope === "all" ? "–" : "✓") : ""}</span>
        ${other ? `<span class="taken">${esc(other.name)}</span>` : ""}
      </button>`;
    })
    .join("");
}

function previewHtml() {
  const d = state.editor.draft;
  const user = "friend";
  const fill = (t) => esc((t ?? "").replaceAll("{username}", user));
  const kw = d.trigger.keywords[0] ?? (d.trigger.anyComment ? "🔥🔥" : "…");
  const res = d.delivery.resources.filter((r) => r.url.trim());
  const flow = flowOf(d);
  const asButtons = d.delivery.style === "buttons" && res.length >= 1 && res.length <= 3;
  const deliveryBubble = asButtons
    ? `<div class="bubble in card-msg"><div class="txt">${fill(d.delivery.message || "Here you go 👇")}</div>${res.map((r) => `<span class="b">${esc(r.title || "Open link")}</span>`).join("")}</div>`
    : `<div class="bubble in">${[fill(d.delivery.message), ...res.map((r) => (r.title ? `🔗 ${esc(r.title)}\n${esc(r.url)}` : esc(r.url)))].filter(Boolean).join("\n\n") || "🙌"}</div>`;
  const acc = state.data.account;
  return `
    <div class="phone">
      <div class="phone-top">${acc?.profile_picture_url ? `<img src="${esc(acc.profile_picture_url)}" alt="" style="width:24px;height:24px;border-radius:50%">` : ""}
        ${acc?.ok ? "@" + esc(acc.username) : "Your account"}<span class="grow"></span><span class="muted small">Preview</span></div>
      <div class="phone-body">
        <span class="step-label">On the reel</span>
        <div class="comment-preview"><span class="avatar-fallback"></span><div><b>${user}</b> ${esc(kw)}
          ${d.publicReplies.length ? `<div class="reply"><b>you</b> ${fill(d.publicReplies[0])}</div>` : ""}</div></div>
        <span class="step-label">In their DMs</span>
        ${flow !== "instant" ? `<div class="bubble in card-msg"><div class="txt">${fill(d.opener.text || "Tap below 👇")}</div><span class="b">${esc(d.opener.button || "Send it")}</span></div>
          <div class="bubble out">${esc(d.opener.button || "Send it")}</div>` : ""}
        ${flow === "followers" ? `<span class="step-label">If not following</span>
          <div class="bubble in card-msg"><div class="txt">${fill(d.followPrompt.text || "Please follow me first 🙌")}</div><span class="b">${esc(d.followPrompt.button || "I followed ✅")}</span></div>
          <div class="bubble out">${esc(d.followPrompt.button || "I followed ✅")}</div>
          <span class="step-label">Once following</span>` : ""}
        ${deliveryBubble}
      </div>
    </div>`;
}

function renderEditor() {
  const root = document.getElementById("editor-root");
  if (!root) return;
  if (!state.editor) {
    root.innerHTML = "";
    document.body.style.overflow = "";
    return;
  }
  const active = document.activeElement;
  const activeKey = active?.dataset?.bind ?? (active?.id === "kw-input" ? "#kw" : active?.dataset?.act === "picker-search" ? "#ps" : null);
  const scroll = root.querySelector(".drawer-body")?.scrollTop ?? 0;
  const pickerScroll = root.querySelector("#picker-grid")?.scrollTop ?? 0;
  const openDetails = [...root.querySelectorAll("details.more")].map((x) => x.open);
  root.innerHTML = editorHtml();
  document.body.style.overflow = "hidden";
  root.querySelector(".drawer-body").scrollTop = scroll;
  const pg = root.querySelector("#picker-grid");
  if (pg) pg.scrollTop = pickerScroll;
  root.querySelectorAll("details.more").forEach((x, i) => { if (openDetails[i]) x.open = true; });
  if (activeKey) {
    const el =
      activeKey === "#kw" ? root.querySelector("#kw-input")
      : activeKey === "#ps" ? root.querySelector('[data-act="picker-search"]')
      : root.querySelector(`[data-bind="${activeKey}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (el.setSelectionRange && typeof el.value === "string" && !["url", "checkbox"].includes(el.type)) el.setSelectionRange(el.value.length, el.value.length);
    }
  }
}

// Update only the preview and counters while typing (keeps focus & cursor).
function refreshEditorLive(target) {
  const root = document.getElementById("editor-root");
  root.querySelector(".preview").innerHTML = previewHtml();
  const c = target?.parentElement?.querySelector(".counter");
  if (c) c.outerHTML = counter(target.value, target.tagName === "TEXTAREA" ? LIMIT.text : LIMIT.button);
}

function addKeywords(raw) {
  const d = state.editor.draft;
  for (const p of raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) if (!d.trigger.keywords.includes(p)) d.trigger.keywords.push(p);
  state.editor.keywordInput = "";
}

function validate(d) {
  const e = [];
  const flow = flowOf(d);
  if (!d.name.trim()) e.push("Give it a name, so you can find it later.");
  if (d.scope === "media" && !d.mediaIds.length) e.push("Pick at least one reel, or choose “All posts”.");
  if (!d.trigger.keywords.length && !d.trigger.anyComment) e.push("Add a word people should comment, or turn on “Reply to every comment”.");
  if (flow !== "instant") {
    if (!d.opener.text.trim()) e.push("Write the opening DM.");
    if (!d.opener.button.trim()) e.push("Add the opening DM's button text.");
    if (d.opener.button.length > LIMIT.button) e.push(`The opening button text must be ${LIMIT.button} characters or fewer.`);
  }
  if (flow === "followers") {
    if (!d.followPrompt.text.trim()) e.push("Write the message for people who don't follow you yet.");
    if (!d.followPrompt.button.trim()) e.push("Add the “I followed” button text.");
    if (d.followPrompt.button.length > LIMIT.button) e.push(`The follow button text must be ${LIMIT.button} characters or fewer.`);
  }
  if ([d.opener.text, d.followPrompt.text, d.delivery.message].some((t) => t.length > LIMIT.text)) e.push(`Messages must be ${LIMIT.text} characters or fewer.`);
  const res = d.delivery.resources.filter((r) => r.url.trim() || r.title.trim());
  res.forEach((r, i) => { if (!isUrl(r.url)) e.push(`Link ${i + 1}: enter a full address starting with https://`); });
  if (!d.delivery.message.trim() && !res.length) e.push("Add a message or at least one link to send.");
  if (d.delivery.style === "buttons" && res.length <= 3 && res.some((r) => (r.title || "Open link").length > LIMIT.button))
    e.push(`Button text for links must be ${LIMIT.button} characters or fewer (or choose “Plain links”).`);
  return e;
}

function cleanedDraft(d) {
  const out = clone(d);
  out.delivery.resources = out.delivery.resources.filter((r) => r.url.trim()).map((r) => ({ title: r.title.trim(), url: r.url.trim() }));
  if (out.scope === "media") out.excludeMediaIds = [];
  else out.mediaIds = [];
  if (!out.id) delete out.id;
  return out;
}

async function saveEditor() {
  const ed = state.editor;
  if (ed.keywordInput.trim()) addKeywords(ed.keywordInput);
  ed.errors = validate(ed.draft);
  if (ed.errors.length) {
    ed.tab = "form";
    renderEditor();
    document.querySelector("#editor-root .drawer-body").scrollTop = 0;
    return;
  }
  const btn = document.querySelector('#editor-root [data-act="save"]');
  btn.disabled = true;
  btn.textContent = "Saving…";
  try {
    const data = await api("/api/data", { method: "POST", body: { account: state.accountId, action: "saveAutomation", automation: cleanedDraft(ed.draft) } });
    Object.assign(state.data, data);
    state.editor = null;
    render();
    toast(ed.isNew ? "Auto-DM created 🎉" : "Saved");
  } catch (e) {
    toast(e.message, true);
    btn.disabled = false;
    btn.textContent = ed.isNew ? "Create auto-DM" : "Save";
  }
}

// ---------- actions ----------
async function mutate(body, okMsg) {
  try {
    const data = await api("/api/data", { method: "POST", body: { account: state.accountId, ...body } });
    if (data.accountId !== state.accountId || !state.data) return; // switched account meanwhile
    Object.assign(state.data, data);
    render();
    if (okMsg) toast(okMsg);
  } catch (e) {
    toast(e.message, true);
    render();
  }
}

function go(view) {
  if (location.hash === "#" + view) return;
  location.hash = view;
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const ed = state.editor;

  if (act === "overlay") {
    if (ev.target === el) requestCloseEditor();
    return;
  }
  if (["toggle", "setting", "filter", "kw-input", "reel-search", "picker-search", "switch-account", "auto-sort", "act-search"].includes(act)) return; // handled by change/input

  switch (act) {
    case "nav":
      go(el.dataset.view);
      window.scrollTo({ top: 0 });
      return;
    case "new":
      return openEditor(blankAutomation(), true);
    case "new-for":
      return openEditor(blankAutomation([el.dataset.media]), true);
    case "edit": {
      const a = automations().find((x) => x.id === el.dataset.id);
      if (a) openEditor(clone(a), false);
      return;
    }
    case "duplicate": {
      const a = clone(automations().find((x) => x.id === el.dataset.id));
      a.id = null;
      a.name = `${a.name} (copy)`;
      a.enabled = false;
      return openEditor(a, true);
    }
    case "delete": {
      const a = automations().find((x) => x.id === el.dataset.id);
      if (!a) return;
      const ok = await askConfirm({ title: `Delete “${a.name}”?`, body: "People commenting on its reels won't get DMs anymore. This can't be undone.", confirmLabel: "Delete", danger: true });
      if (!ok) return;
      state.editor = null;
      return mutate({ action: "deleteAutomation", id: a.id }, "Auto-DM deleted");
    }
    case "copy-to": {
      const a = automations().find((x) => x.id === el.dataset.id);
      const to = a && (await askAccounts(a));
      if (to) mutate({ action: "copyAutomation", id: a.id, to }, `Copied to ${plural(to.length, "account")}`);
      return;
    }
    case "manage":
      go("overview");
      return switchAccount(el.dataset.id);
    case "new-token": {
      const f = document.getElementById("account-form");
      f.elements.accountId.value = el.dataset.id;
      f.elements.token.focus();
      return;
    }
    case "remove-account": {
      const a = state.acc.accounts.find((x) => x.id === el.dataset.id);
      if (!(await askConfirm({ title: `Remove ${accLabel(a)}?`, body: a.fromEnv ? "The token saved here is removed. The account goes back to the token set in Vercel." : "Its auto-DMs stop working. They are kept, and come back if you add the account again.", confirmLabel: "Remove", danger: true }))) return;
      try {
        await accountAction({ action: "remove", id: a.id });
        await switchAccount(a.id === state.accountId ? null : state.accountId);
        toast("Account removed");
      } catch (e) { toast(e.message, true); }
      return;
    }
    case "claude-key":
      if (state.acc.claude.active && !(await askConfirm({ title: "Make a new key?", body: "The old key stops working straight away.", confirmLabel: "Make new key" }))) return;
      try { state.newKey = (await accountAction({ action: "createClaudeKey" })).key; } catch (e) { toast(e.message, true); }
      return renderMain();
    case "claude-revoke":
      if (!(await askConfirm({ title: "Turn off Claude Code access?", body: "Its key stops working straight away.", confirmLabel: "Turn off", danger: true }))) return;
      try { await accountAction({ action: "revokeClaudeKey" }); state.newKey = ""; toast("Access turned off"); } catch (e) { toast(e.message, true); }
      return renderMain();
    case "refresh":
      try { await loadData(); render(); toast("Up to date"); } catch (e) { toast(e.message, true); }
      return;
    case "reload-media":
      state.media = [];
      state.mediaAfter = null;
      state.mediaState = "idle";
      return loadMedia();
    case "more-media":
      return loadMedia(true);
    case "palette":
      return openPalette();
    case "theme":
      return toggleTheme();
    case "range":
      state.range = Number(el.dataset.v);
      localStorage.setItem("instadm_range", state.range);
      return renderMain();
    case "auto-status":
      state.autoStatus = el.dataset.v;
      return renderMain();
    case "act-filter":
      state.actFilter = el.dataset.v;
      return renderMain();
    case "reel-filter":
      state.reelFilter = el.dataset.v;
      return renderMain();
    case "clear-activity":
      if (await askConfirm({ title: "Clear activity?", body: "This removes the activity history. Your auto-DMs aren't affected.", confirmLabel: "Clear" }))
        mutate({ action: "clearActivity" }, "Activity cleared");
      return;
    case "copy":
      navigator.clipboard?.writeText(el.dataset.text).then(() => toast("Copied"));
      return;
    case "logout":
      await api("/api/auth", { method: "DELETE" }).catch(() => {});
      state.authed = false;
      state.data = null;
      return render();
  }

  if (!ed) return;
  const d = ed.draft;
  switch (act) {
    case "close":
      return requestCloseEditor();
    case "save":
      return saveEditor();
    case "ed-tab":
      ed.tab = el.dataset.v;
      renderEditor();
      document.querySelector("#editor-root .drawer-body").scrollTop = 0;
      return;
    case "scope":
      d.scope = el.dataset.v;
      break;
    case "flow":
      FLOWS.find((f) => f.id === el.dataset.v)?.set(d);
      break;
    case "style":
      d.delivery.style = el.dataset.v;
      break;
    case "pick": {
      const list = d.scope === "media" ? d.mediaIds : d.excludeMediaIds;
      const i = list.indexOf(el.dataset.media);
      if (i >= 0) list.splice(i, 1);
      else list.push(el.dataset.media);
      if (ed.isNew && d.scope === "media" && d.mediaIds.length === 1 && !d.name.trim()) d.name = captionShort(mediaById(d.mediaIds[0]), 36);
      break;
    }
    case "rm-kw":
      d.trigger.keywords.splice(Number(el.dataset.i), 1);
      break;
    case "focus-chips":
      document.getElementById("kw-input")?.focus();
      return;
    case "add-res":
      d.delivery.resources.push({ title: "", url: "" });
      renderEditor();
      document.querySelector(`#editor-root [data-bind="delivery.resources.${d.delivery.resources.length - 1}.title"]`)?.focus();
      return;
    case "rm-res":
      d.delivery.resources.splice(Number(el.dataset.i), 1);
      if (!d.delivery.resources.length) d.delivery.resources.push({ title: "", url: "" });
      break;
    default:
      return;
  }
  ev.preventDefault();
  renderEditor();
});

function rerenderKeepingFocus(selector) {
  const el = document.querySelector(selector);
  const pos = el?.selectionStart;
  renderMain();
  const again = document.querySelector(selector);
  if (again) {
    again.focus();
    if (pos != null) again.setSelectionRange(pos, pos);
  }
}

document.addEventListener("input", (ev) => {
  const el = ev.target;
  if (el.dataset.act === "filter") {
    state.autoFilter = el.value;
    return rerenderKeepingFocus('[data-act="filter"]');
  }
  if (el.dataset.act === "act-search") {
    state.actSearch = el.value;
    return rerenderKeepingFocus('[data-act="act-search"]');
  }
  if (el.dataset.act === "reel-search") {
    state.reelSearch = el.value;
    return rerenderKeepingFocus('[data-act="reel-search"]');
  }
  if (!state.editor) return;
  if (el.dataset.act === "picker-search") {
    state.editor.pickerFilter = el.value;
    document.getElementById("picker-grid").innerHTML = pickerGridHtml();
    return;
  }
  if (el.id === "kw-input") {
    if (el.value.includes(",")) {
      addKeywords(el.value);
      renderEditor();
    } else state.editor.keywordInput = el.value;
    return;
  }
  const bind = el.dataset.bind;
  if (!bind || el.type === "checkbox" || el.tagName === "SELECT") return;
  if (bind === "publicRepliesText") state.editor.draft.publicReplies = el.value.split("\n").map((s) => s.trim()).filter(Boolean);
  else setPath(state.editor.draft, bind, el.value);
  refreshEditorLive(el);
});

document.addEventListener("change", async (ev) => {
  const el = ev.target;
  if (el.dataset.act === "switch-account") {
    if (el.value !== "+") return switchAccount(el.value);
    el.value = state.accountId ?? "+";
    return go("accounts");
  }
  if (el.dataset.act === "auto-sort") {
    state.autoSort = el.value;
    return renderMain();
  }
  if (el.dataset.act === "toggle") {
    return mutate({ action: "toggleAutomation", id: el.dataset.id, enabled: el.checked }, el.checked ? "Turned on" : "Turned off");
  }
  if (el.dataset.act === "setting") {
    const value = el.dataset.invert ? !el.checked : el.checked;
    return mutate({ action: "saveSettings", settings: { [el.dataset.key]: value } }, "Saved");
  }
  if (state.editor && el.dataset.bind && (el.type === "checkbox" || el.tagName === "SELECT")) {
    setPath(state.editor.draft, el.dataset.bind, el.type === "checkbox" ? el.checked : el.value);
    renderEditor();
  }
});

document.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k" && state.authed && !document.querySelector(".dialog")) {
    ev.preventDefault();
    return openPalette();
  }
  if (state.editor && (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    return saveEditor();
  }
  if (ev.key === "Escape" && state.editor) return requestCloseEditor();
  if (ev.target.id === "kw-input") {
    if (ev.key === "Enter") {
      ev.preventDefault();
      addKeywords(ev.target.value);
      renderEditor();
    } else if (ev.key === "Backspace" && !ev.target.value && state.editor.draft.trigger.keywords.length) {
      state.editor.draft.trigger.keywords.pop();
      renderEditor();
    }
  }
});

document.addEventListener("submit", async (ev) => {
  if (ev.target.id === "account-form") {
    ev.preventDefault();
    const { token, accountId: id } = ev.target.elements;
    const btn = ev.target.querySelector('[type="submit"]');
    const err = document.getElementById("account-error");
    btn.disabled = true;
    err.hidden = true;
    try {
      const { added } = await accountAction({ action: "add", token: token.value, id: id.value });
      await switchAccount(added.id);
      toast(`@${added.username} saved`);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      btn.disabled = false;
      if (e.data?.needsId) id.focus();
    }
    return;
  }
  if (ev.target.id !== "login-form") return;
  ev.preventDefault();
  const form = ev.target;
  const btn = form.querySelector("button");
  const err = form.querySelector("#login-error");
  btn.disabled = true;
  btn.textContent = "Logging in…";
  try {
    await api("/api/auth", { method: "POST", body: { password: form.password.value } });
    state.authed = true;
    await start();
  } catch (e) {
    err.hidden = false;
    err.textContent = e.message;
    btn.disabled = false;
    btn.textContent = "Log in";
  }
});

window.addEventListener("hashchange", () => {
  state.view = viewFromHash();
  if (state.data) render();
  if (state.view === "reels" && state.mediaState === "idle") loadMedia();
  if (state.view === "accounts") loadAccounts();
  else state.newKey = "";
});

window.addEventListener("beforeunload", (e) => {
  if (isDirty()) e.preventDefault();
});

async function start() {
  render();
  try {
    await loadData();
  } catch (e) {
    $app.innerHTML = `<div class="boot"><div class="banner bad">${icon("alert")}<div><b>Couldn't load the dashboard</b>${esc(e.message)}</div></div></div>`;
    return;
  }
  render();
  loadMedia();
  if (state.view === "accounts") loadAccounts();
}

(async function boot() {
  try {
    const s = await api("/api/auth");
    state.authed = s.authed;
    state.passwordConfigured = s.passwordConfigured;
  } catch {
    state.authed = false;
  }
  if (state.authed) start();
  else render();
})();
