// Manage the brands: their Instagram account, login and Claude connections.
import { json, unauthorized } from "../lib/auth.js";
import { access, accountsWithLogin, createLogin, deleteLogin } from "../lib/logins.js";
import { getAccounts, matchAccount, publicAccount, removeAccount, saveAccount, saveBrand } from "../lib/accounts.js";
import { identifyToken } from "../lib/instagram.js";
import { getAutomations, getDaily, getPosts, getSettings, getUnknownAccounts, storageConfigured } from "../lib/store.js";
import { disconnect, getChannel, youtubeReady } from "../lib/youtube.js";
import { connectInstagram, instagramReady, instagramSignIn, instagramUrl, PATH } from "../lib/instagram-login.js";
import { addressOf, redirectTo } from "../lib/signin.js";
import { claudeKeyInfo, createClaudeKey, revokeClaudeKey } from "../lib/claude-key.js";
import { claudeApps, disconnectClaude, forgetBrand } from "../lib/claude-oauth.js";

async function overview({ owner, accounts }) {
  const logins = await accountsWithLogin();
  return {
    accounts: await Promise.all(
      accounts.map(async (a) => {
        const [autos, settings, daily, posts, claude] = await Promise.all([getAutomations(a.id), getSettings(a.id), getDaily(a.id, 30), getPosts(a.id), claudeKeyInfo(a.id)]);
        const planned = posts.filter((p) => p.status === "scheduled");
        const rows = Object.values(daily).flatMap((d) => Object.values(d));
        const sum = (k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);
        return { ...publicAccount(a), hasLogin: logins.has(a.id), claude: owner ? claude : null, scheduled: new Set(planned.map((p) => p.group ?? p.id)).size, nextPost: planned.map((p) => p.at).sort()[0] ?? null, youtube: await getChannel(a.id), active: autos.filter((x) => x.enabled).length, total: autos.length, paused: settings.paused, month: { comments: sum("comments"), delivered: sum("delivered") } };
      })
    ),
    // Other accounts and the Claude key (which opens every account) are the owner's business.
    unknown: owner ? (await getUnknownAccounts()).filter((u) => !accounts.some((a) => a.ig === u.id)) : [],
    youtubeReady: youtubeReady(),
    instagramReady: instagramReady(),
    claude: owner ? await claudeKeyInfo() : null,
    claudeApps: owner ? await claudeApps() : [],
  };
}

// GET                     → the brands
// GET ?instagram=BRAND_ID → sends the browser to Meta to log in
// GET ?code=…&state=…     → Meta sends the browser back here
export async function GET(request) {
  const url = new URL(request.url), q = url.searchParams, here = addressOf(url, PATH);
  if (q.has("state")) {
    const back = (result) => redirectTo(`/?instagram=${result}#accounts`, instagramSignIn.end);
    try {
      const brandId = instagramSignIn.startedFor(request, q.get("state"));
      if (!brandId) return back("expired");
      return back(q.get("code") ? await connectInstagram(brandId, q.get("code"), here) : "cancelled");
    } catch (e) {
      console.error("Instagram login:", e);
      return back("error"); // our side, e.g. storage or a timeout
    }
  }
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    if (q.has("instagram")) {
      const brand = who.accounts.find((a) => a.id === q.get("instagram"));
      if (!brand) return json({ error: "Brand not found" }, 404);
      if (!instagramReady()) return json({ error: "Set META_APP_ID, META_APP_SECRET and META_CONFIG_ID first" }, 409);
      if (process.env.VERCEL && !storageConfigured()) return json({ error: "Connect storage first, or this won't be saved." }, 409);
      const { state, cookie } = instagramSignIn.start(brand.id);
      return redirectTo(instagramUrl(here, state), cookie);
    }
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
        // `brand` says which brand to connect. Without it, the account gets its own.
        const brand = who.owner ? (body.brand ? matchAccount(who.accounts, body.brand) : null) : who.accounts[0];
        if (body.brand && !brand) return json({ error: "Brand not found" }, 404);
        const id = brand?.ig ?? (who.owner ? String(body.id ?? "").trim() : "");
        if (!token) return json({ error: "Paste the access token" }, 400);
        if (!brand?.ig && id && !/^\d{5,25}$/.test(id)) return json({ error: "The account ID is a long number, not the @username" }, 400);
        // A brand that has its account: ask Instagram whose token it is, and fall
        // back to that account's ID only if Instagram doesn't say.
        let found = await identifyToken(token, brand?.ig ? "" : id);
        if (brand?.ig && found.needsId) found = await identifyToken(token, id);
        if (found.ok && brand?.ig && found.id !== brand.ig) return json({ error: "That token is for a different Instagram account" }, 403);
        if (!found.ok) return json({ error: found.error, needsId: found.needsId }, 400);
        const taken = brand && (await getAccounts()).find((a) => a.ig === found.id && a.id !== brand.id);
        if (taken) return json({ error: "That Instagram account already belongs to another brand" }, 409);
        const savedTo = await saveAccount({ id: brand?.id, ig: found.id, token, username: found.username, name: found.name, picture: found.profile_picture_url });
        extra = { added: { id: savedTo, username: found.username } };
        break;
      }
      case "saveBrand": {
        if (body.id && !who.accounts.some((a) => a.id === body.id)) return json({ error: "Brand not found" }, 404);
        const r = await saveBrand({ id: body.id || null, name: body.name, color: body.color });
        if (r.error) return json({ error: r.error }, 400);
        extra = { saved: r.id };
        break;
      }
      case "remove":
        await revokeClaudeKey(String(body.id || "none"));
        await forgetBrand(String(body.id ?? ""));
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
        if (body.id && !who.accounts.some((a) => a.id === body.id)) return json({ error: "Brand not found" }, 404);
        extra = { key: await createClaudeKey(body.id || null) }; // shown once; only its hash is stored
        break;
      case "revokeClaudeKey":
        await revokeClaudeKey(body.id || null);
        break;
      case "disconnectClaude":
        await disconnectClaude(String(body.id ?? ""));
        break;
      default:
        return json({ error: "Unknown action" }, 400);
    }
    return json({ ...(await overview(await access(request))), ...extra });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
}
