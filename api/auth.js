// Logging in to the dashboard, and connecting Claude (/oauth/…, see lib/claude-oauth.js).
import { clearCookie, json, passwordConfigured } from "../lib/auth.js";
import { access, logIn } from "../lib/logins.js";
import { oauthGet, oauthPost, oauthRoute } from "../lib/claude-oauth.js";

async function oauth(handle, route, request) {
  try {
    return await handle(route, request);
  } catch (e) {
    console.error("Claude sign-in:", e);
    return json({ error: "server_error", error_description: "Something went wrong. Try again." }, 500);
  }
}

// GET: am I logged in?
export async function GET(request) {
  const route = oauthRoute(new URL(request.url));
  if (route) return oauth(oauthGet, route, request);
  return json({ authed: Boolean(await access(request)), passwordConfigured: passwordConfigured() });
}

// POST { password }: log in
export async function POST(request) {
  const route = oauthRoute(new URL(request.url));
  if (route) return oauth(oauthPost, route, request);
  if (!passwordConfigured()) {
    return json({ error: "DASHBOARD_PASSWORD is not set. Add it in Vercel → Settings → Environment Variables, then redeploy." }, 503);
  }
  const { password } = await request.json().catch(() => ({}));
  const cookie = await logIn(password);
  if (!cookie) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return json({ error: "Wrong password" }, 401);
  }
  return json({ ok: true }, 200, { "Set-Cookie": cookie });
}

// DELETE: log out
export async function DELETE() {
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie() });
}
