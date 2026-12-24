// The key Claude Code sends to /api/mcp. Only its hash is stored, so it can be
// replaced or revoked in the dashboard but never read back.
import crypto from "node:crypto";
import { deleteShared, getShared, setShared } from "./store.js";

const NAME = "claudeKey"; // { hash, createdAt, lastUsed }
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const read = async () => JSON.parse((await getShared(NAME)) ?? "null");

export async function createClaudeKey() {
  const key = "instadm_" + crypto.randomBytes(32).toString("base64url");
  await setShared(NAME, JSON.stringify({ hash: hash(key), createdAt: new Date().toISOString(), lastUsed: null }));
  return key;
}
export const revokeClaudeKey = () => deleteShared(NAME);

export async function claudeKeyInfo() {
  const k = await read();
  return k ? { active: true, createdAt: k.createdAt, lastUsed: k.lastUsed } : { active: false };
}

export async function checkClaudeKey(request) {
  const given = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!given) return false;
  const k = await read();
  if (!k || !crypto.timingSafeEqual(Buffer.from(hash(given)), Buffer.from(k.hash))) return false;
  // "Last used" only needs to be roughly right, so write it at most every 5 minutes.
  if (!k.lastUsed || Date.now() - Date.parse(k.lastUsed) > 300_000) {
    await setShared(NAME, JSON.stringify({ ...k, lastUsed: new Date().toISOString() }));
  }
  return true;
}
