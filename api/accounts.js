// Manage the connected Instagram accounts and the key Claude Code uses.
import { isAuthed, json, unauthorized } from "../lib/auth.js";
import { getAccounts, publicAccount, removeAccount, saveAccount } from "../lib/accounts.js";
import { identifyToken } from "../lib/instagram.js";
import { getAutomations, getDaily, getSettings, getUnknownAccounts, storageConfigured } from "../lib/store.js";
import { claudeKeyInfo, createClaudeKey, revokeClaudeKey } from "../lib/claude-key.js";

async function overview() {
  const accounts = await getAccounts();
  return {
    accounts: await Promise.all(
      accounts.map(async (a) => {
        const [autos, settings, daily] = await Promise.all([getAutomations(a.id), getSettings(a.id), getDaily(a.id, 30)]);
        const rows = Object.values(daily).flatMap((d) => Object.values(d));
        const sum = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
        return { ...publicAccount(a), active: autos.filter((x) => x.enabled).length, total: autos.length, paused: settings.paused, month: { comments: sum("comments"), delivered: sum("delivered") } };
      })
    ),
    unknown: (await getUnknownAccounts()).filter((u) => !accounts.some((a) => a.id === u.id)),
    claude: await claudeKeyInfo(),
  };
}

export async function GET(request) {
  if (!isAuthed(request)) return unauthorized();
  try {
    return json(await overview());
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}

export async function POST(request) {
  if (!isAuthed(request)) return unauthorized();
  const body = await request.json().catch(() => ({}));
  try {
    if (process.env.VERCEL && !storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
    let extra = {};
    switch (body.action) {
      case "add": {
        const token = String(body.token ?? "").replace(/\s+/g, "");
        const id = String(body.id ?? "").trim();
        if (!token) return json({ error: "Paste the access token" }, 400);
        if (id && !/^\d{5,25}$/.test(id)) return json({ error: "The account ID is a long number, not the @username" }, 400);
        const who = await identifyToken(token, id);
        if (!who.ok) return json({ error: who.error, needsId: who.needsId }, 400);
        await saveAccount({ id: who.id, token, username: who.username, name: who.name, picture: who.profile_picture_url });
        extra = { added: { id: who.id, username: who.username } };
        break;
      }
      case "remove":
        await removeAccount(String(body.id ?? ""));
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
    return json({ ...(await overview()), ...extra });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
