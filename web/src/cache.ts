// What was last on screen, kept in this browser so the next visit starts with it
// while fresh data loads. Cleared on logout and whenever a session ends.
const PREFIX = "instadm_seen:", DAY = 86400_000;
const VERSION = import.meta.url; // new with each release, so old shapes are never read

export function recall<T>(name: string): T | null {
  try {
    const { v, t, value } = JSON.parse(localStorage.getItem(PREFIX + name) ?? "{}");
    return v === VERSION && Date.now() - t < DAY ? (value as T) : null;
  } catch {
    return null;
  }
}
let loggedOut = false;
export const startKeeping = () => { loggedOut = false; };
export function remember(name: string, value: unknown) {
  if (loggedOut) return; // an answer that arrived late
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify({ v: VERSION, t: Date.now(), value }));
  } catch {
    // storage is full or switched off: the next visit just loads normally
  }
}
export function forgetAll() {
  loggedOut = true;
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    // nothing was kept
  }
}
