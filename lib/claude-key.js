// The keys apps send to /api/mcp. Claude itself can connect without one (claude-oauth.js). One can open every brand, and each
// brand can have its own that opens only that brand. Only hashes are stored,
// so a key can be replaced or revoked in the dashboard but never read back.
import crypto from "node:crypto";
import { checkClaudeToken } from "./claude-oauth.js";
import { deleteShared, getShared, setShared } from "./store.js";

const nameOf = (brandId) => (brandId ? `claudeKey:${brandId}` : "claudeKey"); // { hash, createdAt, lastUsed }
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const read = async (brandId) => JSON.parse((await getShared(nameOf(brandId))) ?? "null");

export async function createClaudeKey(brandId = null) {
  // A brand's key starts with its ID, so it can only ever be checked against that brand.
  const key = "instadm_" + (brandId ? brandId + "." : "") + crypto.randomBytes(32).toString("base64url");
  await setShared(nameOf(brandId), JSON.stringify({ hash: hash(key), createdAt: new Date().toISOString(), lastUsed: null }));
  return key;
}
export const revokeClaudeKey = (brandId = null) => deleteShared(nameOf(brandId));

export async function claudeKeyInfo(brandId = null) {
  const k = await read(brandId);
  return k ? { active: true, createdAt: k.createdAt, lastUsed: k.lastUsed } : { active: false };
}

/** null for a wrong key, otherwise { brands }: a list of IDs, or null for every brand. */
export async function checkClaudeKey(request) {
  const given = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!given) return null;
  if (given.startsWith("instadmc_")) return checkClaudeToken(given);
  const brandId = given.match(/^instadm_([a-z0-9]{1,40})\./)?.[1] ?? null;
  const k = await read(brandId);
  if (!k || !crypto.timingSafeEqual(Buffer.from(hash(given)), Buffer.from(k.hash))) return null;
  // "Last used" only needs to be roughly right, so write it at most every 5 minutes.
  if (!k.lastUsed || Date.now() - Date.parse(k.lastUsed) > 300_000) {
    await setShared(nameOf(brandId), JSON.stringify({ ...k, lastUsed: new Date().toISOString() }));
  }
  return { brands: brandId ? [brandId] : null };
}
