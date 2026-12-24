// The Instagram accounts this app manages.
//
//  - The account in the environment variables (IG_USER_ID + IG_ACCESS_TOKEN) is
//    always included, if set.
//  - More accounts are added in the dashboard. Their tokens are encrypted
//    before they are stored, and are never sent to the browser or to Claude.
import crypto from "node:crypto";
import { getShared, setShared, primaryId } from "./store.js";

const KEY = "accounts";
const PROFILES = "profiles"; // { [id]: { username, name, picture } }, for display

// ---------- token encryption (AES-256-GCM) ----------
// Set TOKEN_ENCRYPTION_KEY to use a dedicated key; otherwise VERIFY_TOKEN is
// used. If that value changes, added accounts need their token pasted again.
function cryptoKey() {
  const secret = (process.env.TOKEN_ENCRYPTION_KEY || process.env.VERIFY_TOKEN || "").trim();
  if (!secret) throw new Error("Set VERIFY_TOKEN (or TOKEN_ENCRYPTION_KEY) before adding accounts.");
  return crypto.createHash("sha256").update("instadm-token|" + secret).digest();
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", cryptoKey(), iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}
export function decrypt(blob) {
  try {
    const [iv, tag, data] = String(blob).split(".").map((s) => Buffer.from(s, "base64url"));
    const d = crypto.createDecipheriv("aes-256-gcm", cryptoKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    return ""; // the key changed: the account shows as "needs a new token"
  }
}

// ---------- list ----------
async function readStored() {
  const raw = await getShared(KEY);
  return raw ? JSON.parse(raw) : []; // throw on bad data rather than overwrite it
}
const writeStored = (list) => setShared(KEY, JSON.stringify(list));

const envId = () => (process.env.IG_USER_ID ?? "").trim();

// Internal list, tokens included. Use publicAccount() before returning one to a client.
export async function getAccounts() {
  const [stored, profiles] = await Promise.all([readStored(), readProfiles()]);
  const list = stored.map((a) => ({ ...a, token: decrypt(a.token), fromEnv: a.id === envId() }));
  if (envId() && !list.some((a) => a.id === envId())) {
    list.unshift({ id: envId(), token: (process.env.IG_ACCESS_TOKEN ?? "").trim(), fromEnv: true });
  }
  return list.map((a) => ({ ...profiles[a.id], ...a }));
}

const readProfiles = async () => JSON.parse((await getShared(PROFILES)) ?? "{}");
export async function saveProfile(id, { username, name, picture }) {
  const all = await readProfiles();
  const next = { username, name, picture };
  if (JSON.stringify(all[id]) === JSON.stringify(next)) return;
  await setShared(PROFILES, JSON.stringify({ ...all, [id]: next }));
}

export const publicAccount = ({ id, username, name, picture, fromEnv, token, addedAt }) => ({
  id,
  username: username ?? null,
  name: name ?? null,
  picture: picture ?? null,
  fromEnv: Boolean(fromEnv),
  hasToken: Boolean(token),
  tokenType: token ? (token.startsWith("EAA") ? "facebook" : "instagram") : null,
  addedAt: addedAt ?? null,
});

// Find by ID or @username.
export function matchAccount(accounts, ref) {
  const r = String(ref ?? "").trim().replace(/^@/, "").toLowerCase();
  return accounts.find((a) => a.id === r || (a.username && a.username.toLowerCase() === r)) ?? null;
}

export async function saveAccount({ id, token, username, name, picture }) {
  await primaryId(); // pin the original account's data before the list changes
  const list = await readStored();
  const i = list.findIndex((a) => a.id === id);
  const entry = { id, token: encrypt(token), addedAt: list[i]?.addedAt ?? new Date().toISOString() };
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  await writeStored(list);
  await saveProfile(id, { username, name, picture });
}

// Removes the connection only. Auto-DMs and activity stay in storage, so
// adding the same account again brings them back.
export async function removeAccount(id) {
  const list = await readStored();
  await writeStored(list.filter((a) => a.id !== id));
}

// ---------- which account is a webhook event for? ----------
export function accountForEntry(accounts, entryId) {
  const exact = accounts.find((a) => a.id === String(entryId ?? ""));
  if (exact) return exact;
  return accounts.length === 1 ? accounts[0] : null; // never guess between accounts
}
