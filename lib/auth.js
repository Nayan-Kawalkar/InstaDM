// Passwords and session cookies: signed, HttpOnly, valid for 7 days.
// logins.js decides what each session may open.
import crypto from "node:crypto";

const COOKIE = "instadm_session";
const MAX_AGE = 7 * 24 * 3600;

const password = () => (process.env.DASHBOARD_PASSWORD ?? "").trim();
export const passwordConfigured = () => password().length > 0;

// Changing DASHBOARD_PASSWORD logs out every existing session.
const key = () => `${password()}|${process.env.APP_SECRET ?? ""}|instadm-session`;
const sign = (payload) => crypto.createHmac("sha256", key()).update(payload).digest("hex");

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function checkPassword(input) {
  if (!passwordConfigured()) return false;
  const h = (s) => crypto.createHash("sha256").update(String(s)).digest();
  return crypto.timingSafeEqual(h(input ?? ""), h(password()));
}

// Cookie value: "<expiry>.<signature>" for the owner, or
// "<expiry>.<accountId>.<signature>" for someone with one account's login.
const payload = (exp, accountId, secret) => (accountId ? `account|${exp}|${accountId}|${secret}` : exp);

export function sessionCookie(accountId, secret) {
  const exp = String(Date.now() + MAX_AGE * 1000);
  const value = [exp, accountId, sign(payload(exp, accountId, secret))].filter(Boolean).join(".");
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${MAX_AGE}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

// What the cookie claims. Not proven until the signature is checked.
export function readSession(request) {
  if (!passwordConfigured()) return null;
  const cookies = Object.fromEntries(
    (request.headers.get("cookie") ?? "").split(";").map((c) => {
      const i = c.indexOf("=");
      return [c.slice(0, i).trim(), c.slice(i + 1).trim()];
    })
  );
  const parts = (cookies[COOKIE] ?? "").split(".");
  if (parts.length < 2 || parts.length > 3) return null;
  const [exp, accountId] = parts.length === 3 ? parts : [parts[0], null];
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return null;
  return { exp, accountId, sig: parts.at(-1) };
}
export const signedBy = (s, secret) => safeEqual(s.sig, sign(payload(s.exp, s.accountId, secret)));

export function ownerSession(request) {
  const s = readSession(request);
  return Boolean(s && !s.accountId && signedBy(s));
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });

export const unauthorized = () => json({ error: "Not logged in" }, 401);
