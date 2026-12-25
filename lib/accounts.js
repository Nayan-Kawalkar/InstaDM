// The brands this app manages. A brand is one Instagram account and one YouTube
// channel that post together; it has its own schedule, auto-DMs, login and
// Claude key. In the code a brand is an "account":
//
//  - `id` never changes, and all its data is stored under it.
//  - `ig` is its Instagram account's ID, or null until one is connected. For a
//    brand that began as an Instagram account, both are the same number.
//
//  - The account in the environment variables (IG_USER_ID + IG_ACCESS_TOKEN) is
//    always included, if set.
//  - More accounts are added in the dashboard. Their tokens are encrypted
//    before they are stored, and are never sent to the browser or to Claude.
import crypto from "node:crypto";
import { getShared, setShared, primaryId } from "./store.js";

const KEY = "accounts";
const BRANDS = "brands"; // { [id]: { brand, color } }
export const COLORS = 6;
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
  const [stored, profiles, brands] = await Promise.all([readStored(), readProfiles(), readBrands()]);
  const list = stored.filter((a) => !a.removed).map((a) => ({ ...a, ig: igOf(a), token: a.token ? decrypt(a.token) : "", fromEnv: a.id === envId() }));
  if (envId() && !list.some((a) => a.id === envId())) {
    list.unshift({ id: envId(), ig: envId(), token: (process.env.IG_ACCESS_TOKEN ?? "").trim(), fromEnv: true });
  }
  return list.map((a) => ({ ...profiles[a.id], ...brands[a.id], ...a }));
}
// Brands made in the dashboard have IDs like "b3f…"; older ones use their Instagram ID.
const igOf = (a) => a.ig ?? (/^\d+$/.test(a.id) ? a.id : null);

const readBrands = async () => JSON.parse((await getShared(BRANDS)) ?? "{}");
/** Names a brand, or makes a new one if there's no id. Returns { id } or { error }. */
export async function saveBrand({ id, name, color }) {
  const brand = String(name ?? "").replace(/\s+/g, " ").trim();
  if (!brand || brand.length > 40) return { error: "Give the brand a name of up to 40 characters" };
  // Claude picks brands by name, so a name must point to one brand only.
  const same = brand.replace(/^@/, "").toLowerCase();
  if ((await getAccounts()).some((a) => a.id !== id && [a.id, a.ig, a.username?.toLowerCase(), a.brand?.toLowerCase()].includes(same))) return { error: "Another brand already uses that name" };
  if (!id) {
    await primaryId(); // pin the original account's data before the list changes
    id = "b" + crypto.randomBytes(8).toString("hex");
    await writeStored([...(await readStored()), { id, ig: null, token: "", addedAt: new Date().toISOString() }]);
  }
  await setShared(BRANDS, JSON.stringify({ ...(await readBrands()), [id]: { brand, color: Math.min(COLORS - 1, Math.max(0, Math.trunc(Number(color)) || 0)) } }));
  return { id };
}

const readProfiles = async () => JSON.parse((await getShared(PROFILES)) ?? "{}");
export async function saveProfile(id, { username, name, picture }) {
  const all = await readProfiles();
  const next = { username, name, picture };
  if (JSON.stringify(all[id]) === JSON.stringify(next)) return;
  await setShared(PROFILES, JSON.stringify({ ...all, [id]: next }));
}

export const publicAccount = ({ id, ig, brand, color, username, name, picture, fromEnv, token, addedAt }) => ({
  id,
  brand: brand ?? null,
  color: color ?? 0,
  instagram: Boolean(ig),
  username: username ?? null,
  name: name ?? null,
  picture: picture ?? null,
  fromEnv: Boolean(fromEnv),
  hasToken: Boolean(token),
  tokenType: token ? (token.startsWith("EAA") ? "facebook" : "instagram") : null,
  addedAt: addedAt ?? null,
});

// Find by ID, @username or brand name.
export function matchAccount(accounts, ref) {
  const r = String(ref ?? "").trim().replace(/^@/, "").toLowerCase();
  if (!r) return null;
  for (const is of [(a) => a.id === r, (a) => a.username?.toLowerCase() === r, (a) => a.brand?.toLowerCase() === r]) {
    const found = accounts.find(is);
    if (found) return found;
  }
  return null;
}

/** Connects an Instagram account: to the brand `id`, or else to its own brand. Returns the brand's ID. */
export async function saveAccount({ id = null, ig, token, username, name, picture }) {
  await primaryId(); // pin the original account's data before the list changes
  const list = await readStored();
  // An account that was here before gets its old brand back, with everything in it.
  id ??= list.find((a) => igOf(a) === ig)?.id ?? ig;
  const i = list.findIndex((a) => a.id === id);
  const entry = { id, ig, token: encrypt(token), addedAt: list[i]?.addedAt ?? new Date().toISOString(), tokenAt: new Date().toISOString() };
  if (i >= 0) list[i] = entry;
  else list.push(entry);
  await writeStored(list);
  await saveProfile(id, { username, name, picture });
  return id;
}

/** Swaps a renewed token in, unless the brand got another one in the meantime. */
export async function replaceToken(id, old, token) {
  const list = await readStored();
  const entry = list.find((a) => a.id === id);
  if (!entry?.token || decrypt(entry.token) !== old) return;
  Object.assign(entry, { token: encrypt(token), tokenAt: new Date().toISOString() });
  await writeStored(list);
}

// Removes the connection only. Auto-DMs and activity stay in storage, so
// adding the same account again brings them back.
export async function removeAccount(id) {
  const list = await readStored();
  // Brands with their own ID leave a note of which Instagram account they had.
  await writeStored(list.flatMap((a) => (a.id !== id ? [a] : a.ig && a.ig !== a.id ? [{ id, ig: a.ig, token: "", removed: true }] : [])));
}

// ---------- which account is a webhook event for? ----------
export function accountForEntry(accounts, entryId) {
  const withInstagram = accounts.filter((a) => a.ig);
  const exact = withInstagram.find((a) => a.ig === String(entryId ?? ""));
  if (exact) return exact;
  return withInstagram.length === 1 ? withInstagram[0] : null; // never guess between accounts
}
