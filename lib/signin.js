// Protects the trips to Google's and Instagram's sign-in pages. They send the
// person back in a request that may carry no login cookie, so a short-lived
// signed cookie remembers which browser started, and for which brand.
import crypto from "node:crypto";

const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function signIn(name, path) {
  const cookieName = "instadm_" + name;
  const flags = `Path=${path}; HttpOnly; Secure; SameSite=Lax`;
  const sign = (s) => crypto.createHmac("sha256", `${process.env.DASHBOARD_PASSWORD}|${process.env.APP_SECRET ?? ""}|instadm-${name}`).update(s).digest("hex");
  return {
    start(acctId) {
      const state = crypto.randomBytes(24).toString("base64url");
      const value = `${Date.now() + 10 * 60_000}.${acctId}.${state}`;
      return { state, cookie: `${cookieName}=${value}.${sign(value)}; ${flags}; Max-Age=600` };
    },
    end: `${cookieName}=; ${flags}; Max-Age=0`,
    /** The brand this browser started connecting, or null. */
    startedFor(request, state) {
      const value = (request.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${cookieName}=([^;]+)`))?.[1] ?? "";
      const [exp, acctId, nonce, sig] = value.split(".");
      if (!sig || !state || !same(sig, sign(`${exp}.${acctId}.${nonce}`)) || !same(nonce, state) || Number(exp) < Date.now()) return null;
      return acctId;
    },
  };
}

export const redirectTo = (to, cookie) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Set-Cookie": cookie } });
export const addressOf = (url, path) => `${url.hostname === "localhost" ? "http" : "https"}://${url.host}${path}`;
