// Who is using the dashboard, and which accounts they may touch.
//
//  - The owner logs in with DASHBOARD_PASSWORD and manages every account.
//  - An account can have its own login, made by the owner. It opens that one
//    account only. Its password is random and only its hash is stored.
import crypto from "node:crypto";
import { checkPassword, ownerSession, readSession, sessionCookie, signedBy } from "./auth.js";
import { getAccounts } from "./accounts.js";
import { getShared, setShared } from "./store.js";

const NAME = "logins"; // { [accountId]: { hash, createdAt } }
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const read = async () => JSON.parse((await getShared(NAME)) ?? "{}");

export async function createLogin(accountId) {
  const password = crypto.randomBytes(15).toString("base64url"); // 120 bits: can't be guessed
  await setShared(NAME, JSON.stringify({ ...(await read()), [accountId]: { hash: hash(password), createdAt: new Date().toISOString() } }));
  return password;
}
export async function deleteLogin(accountId) {
  const { [accountId]: gone, ...rest } = await read();
  if (gone) await setShared(NAME, JSON.stringify(rest));
}
export const accountsWithLogin = async () => new Set(Object.keys(await read()));

// The right session cookie for a password, or null if it's wrong.
export async function logIn(password) {
  if (checkPassword(password)) return sessionCookie();
  const given = hash(String(password ?? "").trim());
  const match = Object.entries(await read()).find(([, l]) => l.hash === given);
  return match ? sessionCookie(match[0], match[1].hash) : null;
}

/**
 * The one gate for dashboard requests: null if not logged in, otherwise
 * { owner, accounts }. `accounts` holds only what this person may see or
 * change, so a handler that looks accounts up there can't reach the others.
 */
export async function access(request) {
  if (ownerSession(request)) return { owner: true, accounts: await getAccounts() };
  const s = readSession(request);
  if (!s?.accountId) return null;
  const login = (await read())[s.accountId];
  // Signed with the login's hash: a new password or "turn off" ends the session at once.
  if (!login || !signedBy(s, login.hash)) return null;
  const accounts = (await getAccounts()).filter((a) => a.id === s.accountId);
  return accounts.length ? { owner: false, accounts } : null;
}
