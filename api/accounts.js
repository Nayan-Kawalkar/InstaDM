// Manage the connected Instagram accounts and the key Claude Code uses.
import { json, unauthorized } from "../lib/auth.js";
import { access, accountsWithLogin, createLogin, deleteLogin } from "../lib/logins.js";
import { matchAccount, publicAccount, removeAccount, saveAccount } from "../lib/accounts.js";
import { identifyToken } from "../lib/instagram.js";
import { getAutomations, getDaily, getSettings, getUnknownAccounts, storageConfigured } from "../lib/store.js";
import { disconnect, getChannel, youtubeReady } from "../lib/youtube.js";
import { claudeKeyInfo, createClaudeKey, revokeClaudeKey } from "../lib/claude-key.js";

async function overview({ owner, accounts }) {
  const logins = await accountsWithLogin();
  return {
    accounts: await Promise.all(
      accounts.map(async (a) => {
        const [autos, settings, daily] = await Promise.all([getAutomations(a.id), getSettings(a.id), getDaily(a.id, 30)]);
        const rows = Object.values(daily).flatMap((d) => Object.values(d));
        const sum = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
        return { ...publicAccount(a), hasLogin: logins.has(a.id), youtube: await getChannel(a.id), active: autos.filter((x) => x.enabled).length, total: autos.length, paused: settings.paused, month: { comments: sum("comments"), delivered: sum("delivered") } };
      })
    ),
    // Other accounts and the Claude key (which opens every account) are the owner's business.
    unknown: owner ? (await getUnknownAccounts()).filter((u) => !accounts.some((a) => a.id === u.id)) : [],
    youtubeReady: youtubeReady(),
    claude: owner ? await claudeKeyInfo() : null,
  };
}

export async function GET(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    return json(await overview(who));
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    // With one account's login, the only thing to manage here is that account's own token.
    if (!who.owner && body.action !== "add") return json({ error: "Only the owner can do that" }, 403);
    if (process.env.VERCEL && !storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
    let extra = {};
    switch (body.action) {
      case "add": {
        const token = String(body.token ?? "").replace(/\s+/g, "");
        const id = who.owner ? String(body.id ?? "").trim() : who.accounts[0].id;
        if (!token) return json({ error: "Paste the access token" }, 400);
        if (who.owner && id && !/^\d{5,25}$/.test(id)) return json({ error: "The account ID is a long number, not the @username" }, 400);
        // Someone with one account's login: ask Instagram whose token it is, and
        // fall back to their account's ID only if Instagram doesn't say.
        let found = await identifyToken(token, who.owner ? id : "");
        if (!who.owner && found.needsId) found = await identifyToken(token, id);
        if (found.ok && !who.owner && found.id !== id) return json({ error: "That token is for a different Instagram account" }, 403);
        if (!found.ok) return json({ error: found.error, needsId: found.needsId }, 400);
        await saveAccount({ id: found.id, token, username: found.username, name: found.name, picture: found.profile_picture_url });
        extra = { added: { id: found.id, username: found.username } };
        break;
      }
      case "remove":
        await deleteLogin(String(body.id ?? ""));
        if (!who.accounts.find((a) => a.id === body.id)?.fromEnv) await disconnect(String(body.id ?? ""));
        await removeAccount(String(body.id ?? ""));
        break;
      case "createLogin": {
        const acct = matchAccount(who.accounts, body.id);
        if (!acct) return json({ error: "Account not found" }, 404);
        extra = { password: await createLogin(acct.id) }; // shown once; only its hash is stored
        break;
      }
      case "deleteLogin":
        await deleteLogin(String(body.id ?? ""));
        break;
      case "createClaudeKey":
        extra = { key: await createClaudeKey() }; // shown once; only its hash is stored
        break;
      case "revokeClaudeKey":
        await revokeClaudeKey();
        break;
      default:
        return json({ error: "Unknown action" }, 400);
    }
    return json({ ...(await overview(await access(request))), ...extra });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
