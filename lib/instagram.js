// Thin wrappers around the Instagram Graph API.
//
// Two kinds of token exist, and each only works on its own host:
//   "IGAA..." (Instagram Login)            → graph.instagram.com
//   "EAA..."  (Unified / Facebook Login)   → graph.facebook.com
// The host is picked automatically from the token.
//
// Every function takes the account to act as: { ig, token }.

const VERSION = "v27.0";
export const graphBase = (token = "") =>
  token.startsWith("EAA")
    ? `https://graph.facebook.com/${VERSION}`
    : `https://graph.instagram.com/${VERSION}`;

const igId = (acct) => acct.ig ?? acct.id;

async function call(acct, method, path, body) {
  if (!acct?.token) return { ok: false, data: {}, error: acct?.ig === null ? "Instagram isn't connected to this brand yet" : "This account needs a new access token" };
  const res = await fetch(`${graphBase(acct.token)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${acct.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { ok: res.ok, status: res.status, data, error: data?.error?.message };
}

// ---------- message builders ----------
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

// buttons: [{ type: "postback", title, payload } | { type: "web_url", title, url }]
export const buttonMessage = (text, buttons) => ({
  attachment: {
    type: "template",
    payload: {
      template_type: "button",
      text: clip(text || " ", 640),
      buttons: buttons.slice(0, 3).map((b) => ({ ...b, title: clip(b.title || "Open", 20) })),
    },
  },
});

/**
 * Send a DM. `to` is { id } (a person) or { comment_id } (private reply to a
 * comment). If `message` is a button template and Instagram rejects it, the
 * plain-text `fallbackText` is sent instead.
 */
export async function sendMessage(acct, to, message, fallbackText, label = "DM") {
  const send = (m) => call(acct, "POST", `/${igId(acct)}/messages`, { recipient: to, message: m });
  let r = await send(message);
  if (!r.ok && message.attachment && fallbackText) {
    console.warn(`${label}: button message rejected (${r.error}); sending text instead`);
    r = await send({ text: fallbackText });
    return log(`${label} (text fallback)`, r);
  }
  return log(label, r);
}

export async function replyToComment(acct, commentId, message) {
  return log("Public reply", await call(acct, "POST", `/${commentId}/replies`, { message }));
}

// Returns { username, follows }: follows is true/false, or null if the check failed.
export async function getUserProfile(acct, userId) {
  const r = await call(acct, "GET", `/${userId}?fields=username,is_user_follow_business`);
  if (!r.ok) {
    console.error("Profile lookup FAILED:", JSON.stringify(r.data));
    return { username: undefined, follows: null, error: r.error };
  }
  const f = r.data.is_user_follow_business;
  return { username: r.data.username, follows: typeof f === "boolean" ? f : null };
}

// ---------- used by the dashboard ----------
export async function getAccount(acct) {
  const r = await call(acct, "GET",
    `/${igId(acct)}?fields=username,name,profile_picture_url,followers_count,media_count`
  );
  return r.ok ? { ok: true, ...r.data } : { ok: false, error: r.error ?? "Could not reach Instagram" };
}

const INSIGHTS = "views,reach,saved,shares";
const insightsOf = (m) => {
  const v = Object.fromEntries((m.insights?.data ?? []).map((x) => [x.name, x.values?.[0]?.value]));
  return { views: v.views ?? null, reach: v.reach ?? null, saves: v.saved ?? null, shares: v.shares ?? null };
};

// Views, reach, saves and shares need the insights permission. Without it, the
// posts still load, with `insights: false`.
export async function getMedia(acct, { after, limit = 30 } = {}) {
  const fields =
    "id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp,comments_count,like_count";
  const page = (extra = "") => {
    const q = new URLSearchParams({ fields: fields + extra, limit: String(limit) });
    if (after) q.set("after", after);
    return call(acct, "GET", `/${igId(acct)}/media?${q}`);
  };
  let insights = true;
  let r = await page(`,insights.metric(${INSIGHTS})`);
  const code = r.data?.error?.code;
  if (!r.ok && r.data?.error && code !== 190) {
    r = await page();
    insights = !(code === 10 || (code >= 200 && code < 300));
    // One post without insights (from before the account was professional) fails the whole list, so ask one by one.
    if (r.ok && insights) await Promise.all((r.data.data ?? []).map(async (m) => {
      const one = await call(acct, "GET", `/${m.id}/insights?metric=${INSIGHTS}`);
      if (one.ok) m.insights = one.data;
    }));
  }
  if (!r.ok) return { ok: false, error: r.error ?? "Could not load posts" };
  return {
    ok: true,
    insights,
    items: (r.data.data ?? []).map((m) => ({
      id: m.id,
      caption: m.caption ?? "",
      type: m.media_product_type === "REELS" ? "REEL" : m.media_type,
      thumb: m.thumbnail_url ?? m.media_url ?? null,
      permalink: m.permalink,
      timestamp: m.timestamp,
      comments: m.comments_count ?? 0,
      likes: m.like_count ?? 0,
      ...insightsOf(m),
    })),
    after: r.data.paging?.next ? r.data.paging?.cursors?.after : null,
  };
}

// ---------- publishing ----------
// Instagram downloads the files itself from their public links, prepares them
// in a "container", and the container is then published.
export const createContainer = (acct, fields) => call(acct, "POST", `/${igId(acct)}/media`, fields);
export const publishContainer = (acct, id) => call(acct, "POST", `/${igId(acct)}/media_publish`, { creation_id: id });
// status_code: IN_PROGRESS | FINISHED | PUBLISHED | ERROR | EXPIRED
export const containerStatus = (acct, id) => call(acct, "GET", `/${id}?fields=status_code,status`);
/** The account's post with this caption, made since a moment. Null unless exactly one fits. */
export async function findPosted(acct, caption, since) {
  const r = await call(acct, "GET", `/${igId(acct)}/media?fields=id,caption,timestamp&limit=10`);
  const found = (r.data?.data ?? []).filter((m) => (m.caption ?? "").trim() === caption && Date.parse(m.timestamp) >= since);
  return r.ok && found.length === 1 ? found[0].id : null;
}
export async function getPermalink(acct, mediaId) {
  const r = await call(acct, "GET", `/${mediaId}?fields=permalink`);
  return r.ok ? r.data.permalink ?? null : null;
}

/** Where the photos and videos of one of the account's posts can be downloaded, for a short while. */
export async function getMediaFiles(acct, mediaId) {
  const r = await call(acct, "GET", `/${mediaId}?fields=media_type,media_url,children{media_type,media_url}`);
  const files = r.ok ? (r.data.children?.data ?? [r.data]).map((m) => ({ url: m.media_url, type: m.media_type === "VIDEO" ? "video" : "image" })) : [];
  return files.every((f) => f.url) ? files : []; // left out for videos with someone else's music
}

// Work out which account a pasted token belongs to. `id` is only needed when
// Instagram can't tell us (some Unified-login tokens).
export async function identifyToken(token, id) {
  const fields = "username,name,profile_picture_url";
  if (!id) {
    const me = await call({ token }, "GET", `/me?fields=user_id,${fields}`);
    if (me.ok && me.data.user_id && me.data.username) return { ok: true, ...me.data, id: String(me.data.user_id) };
    if (!me.ok && !token.startsWith("EAA")) return { ok: false, error: me.error };
    return { ok: false, needsId: true, error: "Instagram didn't say which account this token is for. Add the account ID too: the long number under the username in Meta's token window." };
  }
  const r = await call({ token }, "GET", `/${id}?fields=${fields}`);
  if (!r.ok || !r.data.username) return { ok: false, error: r.error ?? "That ID is not an Instagram professional account" };
  return { ok: true, ...r.data, id: String(id) };
}

/** Asks Instagram to send this account's comments and DMs to our webhook. */
export const subscribeToEvents = (acct) => call(acct, "POST", `/${igId(acct)}/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks`);

export async function getComments(acct, mediaId, { after, limit = 50 } = {}) {
  const q = new URLSearchParams({ fields: "id,text,username,timestamp,like_count,replies{id,text,username,timestamp}", limit: String(limit) });
  if (after) q.set("after", after);
  const r = await call(acct, "GET", `/${mediaId}/comments?${q}`);
  if (!r.ok) return { ok: false, error: r.error ?? "Could not load comments" };
  return {
    ok: true,
    items: (r.data.data ?? []).map((c) => ({ ...c, replies: c.replies?.data ?? [] })),
    after: r.data.paging?.next ? r.data.paging?.cursors?.after : null,
  };
}

export async function getConversations(acct, { limit = 20 } = {}) {
  const q = new URLSearchParams({ platform: "instagram", fields: "id,updated_time,participants", limit: String(limit) });
  const r = await call(acct, "GET", `/${igId(acct)}/conversations?${q}`);
  if (!r.ok) return { ok: false, error: r.error ?? "Could not load conversations" };
  return { ok: true, items: (r.data.data ?? []).map((c) => ({ id: c.id, updated: c.updated_time, participants: c.participants?.data ?? [] })) };
}

export async function getMessages(acct, conversationId, { limit = 20 } = {}) {
  const q = new URLSearchParams({ fields: `messages.limit(${limit}){id,created_time,from,to,message}` });
  const r = await call(acct, "GET", `/${conversationId}?${q}`);
  if (!r.ok) return { ok: false, error: r.error ?? "Could not load messages" };
  return { ok: true, items: r.data.messages?.data ?? [] };
}

function log(label, r) {
  if (r.ok) console.log(`${label} OK:`, JSON.stringify(r.data));
  else console.error(`${label} FAILED:`, JSON.stringify(r.data));
  return r;
}
