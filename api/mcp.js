// MCP server (Streamable HTTP, stateless) so Claude can manage InstaDM.
// It signs in with /connect, or with a key from the dashboard → Claude.
import { json } from "../lib/auth.js";
import { checkClaudeKey } from "../lib/claude-key.js";
import { getAccounts } from "../lib/accounts.js";
import { addressOf } from "../lib/signin.js";
import { wwwAuthenticate } from "../lib/claude-oauth.js";
import { INSTRUCTIONS, runTool, TOOLS } from "../lib/claude-tools.js";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

export async function POST(request) {
  let accounts; // the brands this key opens; tools can't see any other
  try {
    const key = await checkClaudeKey(request);
    if (key) accounts = (await getAccounts()).filter((a) => !key.brands || key.brands.includes(a.id));
    if (!key || (key.brands && !accounts.length)) return json({ error: "Not connected. Open the InstaDM dashboard → Claude." }, 401, { "WWW-Authenticate": wwwAuthenticate(new URL(request.url)) });
  } catch (e) {
    return json({ error: e.message }, 500);
  }
  let msg;
  try {
    msg = await request.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON" } }, 400);
  }
  if (!msg || Array.isArray(msg) || typeof msg.method !== "string") {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Send one JSON-RPC request" } }, 400);
  }
  if (msg.id === undefined) return new Response(null, { status: 202 }); // a notification

  const ok = (result) => json({ jsonrpc: "2.0", id: msg.id, result });
  const fail = (code, message) => json({ jsonrpc: "2.0", id: msg.id, error: { code, message } });
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1],
        capabilities: { tools: {} },
        serverInfo: { name: "instadm", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
    case "tools/call": {
      const r = await runTool(msg.params?.name, msg.params?.arguments ?? {}, accounts, addressOf(new URL(request.url), ""));
      return r ? ok(r) : fail(-32602, `Unknown tool: ${msg.params?.name}`);
    }
    default:
      return fail(-32601, `Unknown method: ${msg.method}`);
  }
}

// No server-sent stream and no sessions.
export const GET = () => new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
export const DELETE = GET;
