// Public, non-sensitive status: is the bot configured, and when did Instagram
// last deliver an event? Contains no usernames, comments or secrets.
import { getHeartbeat, storageConfigured, getSettings, getAutomations } from "../lib/store.js";
import { getAccounts } from "../lib/accounts.js";

export async function GET() {
  const e = process.env;
  let heartbeat = {};
  let active = null;
  let paused = null;
  let accounts = null;
  try {
    heartbeat = await getHeartbeat();
    const ids = (await getAccounts()).map((a) => a.id);
    accounts = ids.length;
    active = (await Promise.all(ids.map(getAutomations))).flat().filter((a) => a.enabled).length;
    paused = ids.length > 0 && (await Promise.all(ids.map(getSettings))).every((s) => s.paused);
  } catch (err) {
    heartbeat = { error: err.message };
  }
  return new Response(
    JSON.stringify({
      ok: true,
      configured: {
        verifyToken: Boolean(e.VERIFY_TOKEN),
        appSecret: Boolean(e.APP_SECRET || e.INSTAGRAM_APP_SECRET),
        accessToken: Boolean(e.IG_ACCESS_TOKEN),
        igUserId: Boolean(e.IG_USER_ID),
        dashboardPassword: Boolean(e.DASHBOARD_PASSWORD),
        storage: storageConfigured(),
      },
      accounts,
      activeAutomations: active,
      paused,
      webhook: heartbeat,
      now: new Date().toISOString(),
    }),
    { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } }
  );
}
