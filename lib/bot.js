// The flow: comment → (public reply) → opener DM with button → follow check →
// resources. Automations come from the dashboard (lib/store.js). `acct` is the
// Instagram account the event happened on: { id, token }.
import * as ig from "./instagram.js";
import * as store from "./store.js";
import {
  findForComment,
  findForDmText,
  usesOpener,
  fill,
  deliveryText,
} from "./automations.js";

const PAYLOAD_PREFIX = "GET:";
const isMe = (acct, id) => id && String(id) === String(acct.ig ?? acct.id);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// ---------- Comment on a post/reel ----------
export async function handleComment(acct, c) {
  const commentId = c?.id ?? c?.comment_id; // Meta's docs show both
  const username = c?.from?.username;
  const mediaId = c?.media?.id;
  console.log(`Comment from @${username} on media ${mediaId}: "${c?.text}"`);

  if (!commentId) return;
  if (isMe(acct, c?.from?.id)) return; // our own comments/replies -> prevents loops
  if (c?.parent_id) return; // only top-level comments

  const settings = await store.getSettings(acct.id);
  if (settings.paused) return console.log("Bot is paused, skipping");

  const a = findForComment(await store.getAutomations(acct.id), mediaId, c?.text);
  if (!a) return console.log("No automation for this reel/comment, skipping");
  if (!(await store.claimOnce(`c:${acct.id}:${commentId}`))) return console.log("Duplicate webhook, skipping");

  console.log(`Automation "${a.name}" (${a.id}) matched`);
  await store.incrStat(acct.id, a.id, "comments");
  const base = { automationId: a.id, automation: a.name, user: username, mediaId, text: c?.text };

  if (usesOpener(a)) {
    const text = fill(a.opener.text || "Tap below 👇", username);
    const keyword = a.trigger.keywords[0];
    const fallback = keyword ? `${text}\n\nReply "${keyword}" here and I'll send it 👇` : text;
    const r = await ig.sendMessage(
      acct,
      { comment_id: commentId },
      ig.buttonMessage(text, [
        { type: "postback", title: a.opener.button || "Send it", payload: PAYLOAD_PREFIX + a.id },
      ]),
      fallback,
      "Opener DM"
    );
    if (r.ok) await store.incrStat(acct.id, a.id, "openers");
    await store.logActivity(acct.id, { ...base, type: "opener", ok: r.ok, error: r.error });
  } else {
    const r = await sendDelivery(acct, { comment_id: commentId }, a, username);
    if (r.ok) await store.incrStat(acct.id, a.id, "delivered");
    await store.logActivity(acct.id, { ...base, type: "delivered", ok: r.ok, error: r.error });
  }

  if (a.publicReplies.length) {
    const r = await ig.replyToComment(acct, commentId, fill(pick(a.publicReplies), username));
    if (!r.ok) await store.logActivity(acct.id, { ...base, type: "public_reply", ok: false, error: r.error });
  }
}

// ---------- DM events: button taps and typed messages ----------
export async function handleMessaging(acct, m) {
  const senderId = m?.sender?.id;
  if (!senderId || isMe(acct, senderId)) return; // ignore our own outgoing messages
  if (m.message?.is_echo) return;

  const payload = m.postback?.payload ?? m.message?.quick_reply?.payload;
  const text = m.message?.text;
  if (!payload && !text) return; // seen receipts, reactions, etc.

  const settings = await store.getSettings(acct.id);
  if (settings.paused) return console.log("Bot is paused, skipping");

  const list = await store.getAutomations(acct.id);
  let a = null;
  if (payload?.startsWith(PAYLOAD_PREFIX)) {
    const id = payload.slice(PAYLOAD_PREFIX.length);
    a = list.find((x) => x.id === id && x.enabled) ?? null;
  } else if (text) {
    a = findForDmText(list, text);
  }
  if (!a) return console.log(`DM from ${senderId} matched no automation, leaving it for you`);

  const mid = m.postback?.mid ?? m.message?.mid;
  if (mid && !(await store.claimOnce(`m:${acct.id}:${mid}`))) return console.log("Duplicate webhook, skipping");

  console.log(`DM trigger from ${senderId} for automation "${a.name}"`);
  await deliver(acct, senderId, a, settings);
}

// Check follow (if required), then send the resources or the follow prompt.
async function deliver(acct, userId, a, settings) {
  const { username, follows } = await ig.getUserProfile(acct, userId);
  const base = { automationId: a.id, automation: a.name, user: username ?? userId };

  if (a.requireFollow) {
    const allowed =
      follows === true || (follows === null && settings.sendResourceIfFollowCheckFails);
    console.log(`@${username ?? userId} follows=${follows} -> ${allowed ? "deliver" : "ask to follow"}`);
    if (!allowed) {
      const text = fill(a.followPrompt.text || "Please follow me first, then tap below 🙌", username);
      const r = await ig.sendMessage(
        acct,
        { id: userId },
        ig.buttonMessage(text, [
          { type: "postback", title: a.followPrompt.button || "I followed ✅", payload: PAYLOAD_PREFIX + a.id },
        ]),
        `${text}\n\nReply "${a.trigger.keywords[0] ?? "done"}" once you've followed.`,
        "Follow prompt"
      );
      if (r.ok) await store.incrStat(acct.id, a.id, "followPrompts");
      await store.logActivity(acct.id, { ...base, type: "follow_prompt", ok: r.ok, error: r.error });
      return;
    }
  }

  const r = await sendDelivery(acct, { id: userId }, a, username);
  if (r.ok) await store.incrStat(acct.id, a.id, "delivered");
  await store.logActivity(acct.id, {
    ...base,
    type: "delivered",
    ok: r.ok,
    error: r.error,
    followCheck: a.requireFollow ? follows : undefined,
  });
}

// Resources as link buttons (up to 3) or as a text message.
function sendDelivery(acct, to, a, username) {
  const { resources, style } = a.delivery;
  const text = deliveryText(a, username);
  if (style === "buttons" && resources.length >= 1 && resources.length <= 3) {
    const msg = ig.buttonMessage(fill(a.delivery.message, username) || "Here you go 👇", [
      ...resources.map((r) => ({ type: "web_url", title: r.title || "Open link", url: r.url })),
    ]);
    return ig.sendMessage(acct, to, msg, text, "Resources DM");
  }
  return ig.sendMessage(acct, to, { text }, null, "Resources DM");
}
