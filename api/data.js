// Dashboard data: automations, settings, stats, activity, account status.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import * as store from "../lib/store.js";
import { getAccount } from "../lib/instagram.js";
import { matchAccount, publicAccount, saveProfile } from "../lib/accounts.js";
import { getChannel } from "../lib/youtube.js";
import { copyForAccount } from "../lib/automations.js";

// Followers and the like, asked from Instagram at most once a minute. Errors aren't kept.
const profiles = new Map();
async function profileOf(acct) {
  const known = profiles.get(acct.id);
  if (known?.token === acct.token && Date.now() - known.at < 60_000) return known.account;
  const account = await getAccount(acct);
  // Instagram's picture links expire, so keep the saved profile fresh.
  if (account.ok) {
    profiles.set(acct.id, { token: acct.token, at: Date.now(), account });
    await saveProfile(acct.id, { username: account.username, name: account.name, picture: account.profile_picture_url });
  }
  return account;
}

async function snapshot(who, acct, { withAccount = false } = {}) {
  const [accounts, [automations, settings, stats, activity, account, daily]] = await Promise.all([
    withAccount ? Promise.all(who.accounts.map(async (a) => ({ ...publicAccount(a), youtube: (await getChannel(a.id))?.title ?? null }))) : null,
    acct ? Promise.all([
        store.getAutomations(acct.id),
        store.getSettings(acct.id),
        store.getStats(acct.id),
        store.getActivity(acct.id, 200),
        withAccount ? profileOf(acct) : null,
        withAccount ? store.getDaily(acct.id) : null,
      ])
    : [[], store.DEFAULT_SETTINGS, {}, [], { ok: false, error: "No account added yet" }, {}],
  ]);
  return {
    accountId: acct?.id ?? null,
    automations,
    settings,
    stats,
    activity,
    ...(withAccount ? { account, daily, today: store.dayOf(), owner: who.owner, accounts } : {}),
    status: {
      storage: store.storageConfigured(),
      token: Boolean(acct?.token),
      tokenType: acct?.token?.startsWith("EAA") ? "facebook" : "instagram",
      appSecret: Boolean(process.env.APP_SECRET || process.env.META_APP_SECRET),
      verifyToken: Boolean(process.env.VERIFY_TOKEN),
    },
  };
}

export async function GET(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    // An unknown ID (e.g. an account that was just removed) falls back to the first one.
    const { accounts } = who;
    const acct = matchAccount(accounts, new URL(request.url).searchParams.get("account")) ?? accounts[0];
    return json(await snapshot(who, acct, { withAccount: true }));
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

// POST { action, ... }
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    // Changes must name their account: never write to a guessed one.
    const { accounts } = who;
    const acct = matchAccount(accounts, body.account);
    if (!acct) return json({ error: "That account isn't connected any more. Refresh the page." }, 404);
    switch (body.action) {
      case "saveAutomation":
        await store.upsertAutomation(acct.id, body.automation ?? {});
        break;
      case "deleteAutomation":
        await store.deleteAutomation(acct.id, String(body.id ?? ""));
        break;
      case "toggleAutomation": {
        const list = await store.getAutomations(acct.id);
        const a = list.find((x) => x.id === body.id);
        if (!a) return json({ error: "Automation not found" }, 404);
        a.enabled = Boolean(body.enabled);
        a.updatedAt = new Date().toISOString();
        await store.saveAutomations(acct.id, list);
        break;
      }
      case "copyAutomation": {
        const a = (await store.getAutomations(acct.id)).find((x) => x.id === body.id);
        const targets = [...new Set(body.to ?? [])].map((id) => matchAccount(accounts, id));
        if (!a || !targets.length || targets.includes(null)) return json({ error: "Automation or account not found" }, 404);
        for (const t of targets) await store.upsertAutomation(t.id, copyForAccount(a));
        break;
      }
      case "saveSettings":
        await store.saveSettings(acct.id, body.settings ?? {});
        break;
      case "clearActivity":
        await store.clearActivity(acct.id);
        break;
      default:
        return json({ error: "Unknown action" }, 400);
    }
    return json(await snapshot(who, acct));
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
