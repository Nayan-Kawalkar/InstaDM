import { FIELDS, type Account, type Automation, type Counts, type Data, type Field, type Media } from "./types";

export const LIMIT = { button: 20, text: 640, resources: 10 };

export const num = (n = 0) => new Intl.NumberFormat().format(n);
/** 12,400 → 12.4K */
export const short = (n: number) => (n < 10_000 ? num(n) : new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n));
export const duration = (s: number) => [...(s >= 3600 ? [Math.floor(s / 3600)] : []), Math.floor((s % 3600) / 60), s % 60].map((x, i) => (i ? String(x).padStart(2, "0") : x)).join(":");
export const plural = (n: number, word: string) => `${num(n)} ${word}${n === 1 ? "" : "s"}`;
export const handle = (a: Pick<Account, "username">) => (a.username ? "@" + a.username : "");
/** A brand's name, or its Instagram name until it has one. */
export const brandLabel = (a: Pick<Account, "id" | "brand" | "username">) => a.brand || handle(a) || `Account …${a.id.slice(-4)}`;
export const mediaType = (t: string) => ({ REEL: "Reel", REELS: "Reel", CAROUSEL_ALBUM: "Carousel", VIDEO: "Video" })[t] ?? "Photo";

export function timeAgo(iso?: string | null) {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < -60) return `on ${new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}`;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function captionShort(m: Media | undefined, n = 40) {
  const c = (m?.caption ?? "").replace(/\s+/g, " ").trim();
  return c ? (c.length > n ? c.slice(0, n - 1) + "…" : c) : "No caption";
}

export const scopeSummary = (a: Automation) =>
  a.scope === "all" ? (a.excludeMediaIds.length ? `All posts except ${a.excludeMediaIds.length}` : "All posts and reels") : plural(a.mediaIds.length, "reel");

// Auto-DMs that run on a post. Ones made for that post come first, as in the bot.
export const autosForMedia = (list: Automation[], id: string) =>
  list
    .filter((a) => (a.scope === "all" ? !a.excludeMediaIds.includes(id) : a.mediaIds.includes(id)))
    .sort((x, y) => Number(x.scope === "all") - Number(y.scope === "all"));

// ---------- statistics ----------
const addDays = (day: string, n: number) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400_000).toISOString().slice(0, 10);

export const dayLabel = (day: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) =>
  new Date(day + "T12:00:00").toLocaleDateString(undefined, options);

export function rangeStats({ daily = {}, today }: Data, days: number) {
  const dates = Array.from({ length: days }, (_, i) => addDays(today, i - days + 1));
  const onDay = (d: string, f: Field) => Object.values(daily[d] ?? {}).reduce((n, c) => n + (c[f] ?? 0), 0);
  const total = (list: string[]) => Object.fromEntries(FIELDS.map((f) => [f, list.reduce((n, d) => n + onDay(d, f), 0)])) as Record<Field, number>;
  const byAutomation: Record<string, Counts> = {};
  for (const d of dates)
    for (const [id, c] of Object.entries(daily[d] ?? {})) {
      const sum = (byAutomation[id] ??= {});
      for (const f of FIELDS) sum[f] = (sum[f] ?? 0) + (c[f] ?? 0);
    }
  return {
    points: dates.map((day) => ({ day, comments: onDay(day, "comments"), delivered: onDay(day, "delivered") })),
    total: total(dates),
    before: total(dates.map((d) => addDays(d, -days))),
    byAutomation,
  };
}

// ---------- auto-DM drafts ----------
export type Flow = "followers" | "button" | "instant";
export const flowOf = (d: Automation): Flow => (d.requireFollow ? "followers" : d.opener.enabled ? "button" : "instant");
export const withFlow = (d: Automation, flow: Flow): Automation => ({ ...d, requireFollow: flow === "followers", opener: { ...d.opener, enabled: flow !== "instant" } });

/** Keywords with the comma-separated ones in `text` added. */
export const wordsIn = (keywords: string[], text: string) => [...new Set([...keywords, ...text.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)])];
export const withWords = (d: Automation, text: string): Automation => ({ ...d, trigger: { ...d.trigger, keywords: wordsIn(d.trigger.keywords, text) } });

export const blankAutomation = (reel?: Media): Automation => ({
  id: null,
  name: reel ? captionShort(reel, 36) : "",
  enabled: true,
  scope: "media",
  mediaIds: reel ? [reel.id] : [],
  excludeMediaIds: [],
  trigger: { anyComment: false, keywords: ["link"], matchMode: "contains", dmKeywords: true },
  publicReplies: ["Sent you a DM! 📩", "Check your DMs 🙌", "Just sent it to you ✨"],
  opener: { enabled: true, text: "Hey {username}! 👋 Thanks for commenting. Tap below and I'll send it over.", button: "Send me the link" },
  requireFollow: true,
  followPrompt: { text: "Almost there! 🙌 This is just for my followers. Follow my account, then tap the button below.", button: "I followed ✅" },
  delivery: { message: "Here you go 🎉", resources: [{ title: "", url: "" }], style: "buttons" },
});

const isUrl = (s: string) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(s.trim());

export function validate(d: Automation) {
  const e: string[] = [];
  const flow = flowOf(d);
  if (!d.name.trim()) e.push("Give it a name, so you can find it later.");
  if (d.scope === "media" && !d.mediaIds.length && d.enabled) e.push("Pick at least one reel, or choose “All posts”.");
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
  const links = d.delivery.resources.filter((r) => r.url.trim() || r.title.trim());
  links.forEach((r, i) => {
    if (!isUrl(r.url)) e.push(`Link ${i + 1}: enter a full address starting with https://`);
  });
  if (!d.delivery.message.trim() && !links.length) e.push("Add a message or at least one link to send.");
  if (d.delivery.style === "buttons" && links.length <= 3 && links.some((r) => (r.title || "Open link").length > LIMIT.button))
    e.push(`Button text for links must be ${LIMIT.button} characters or fewer (or choose “Plain links”).`);
  return e;
}

export const forSaving = (d: Automation) => ({
  ...d,
  id: d.id ?? undefined,
  mediaIds: d.scope === "media" ? d.mediaIds : [],
  excludeMediaIds: d.scope === "all" ? d.excludeMediaIds : [],
  publicReplies: d.publicReplies.map((r) => r.trim()).filter(Boolean),
  delivery: { ...d.delivery, resources: d.delivery.resources.filter((r) => r.url.trim()).map((r) => ({ title: r.title.trim(), url: r.url.trim() })) },
});
