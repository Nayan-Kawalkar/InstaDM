import { bundleTime, type Bundle } from "./types";

const MINUTE = 60_000;
export const startOfDay = (d: Date, days = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/** "19:30" on a day, in the viewer's own time zone. */
export function slotOn(day: Date, time: string) {
  const [h, m] = time.split(":").map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

/** A post fills the posting time it sits on, give or take a few minutes. */
export const fills = (b: Bundle, slot: Date) => Math.abs(bundleTime(b) - slot.getTime()) < 15 * MINUTE;

/** The next posting times with nothing planned. */
export function freeSlots(times: string[], posts: Bundle[], count: number) {
  const found: Date[] = [];
  const planned = posts.filter((b) => b.some((p) => p.status === "scheduled" || p.status === "publishing"));
  for (let day = 0; day < 60 && found.length < count; day++)
    for (const time of times) {
      const slot = slotOn(startOfDay(new Date(), day), time);
      if (found.length < count && slot.getTime() > Date.now() + 5 * MINUTE && !planned.some((b) => fills(b, slot))) found.push(slot);
    }
  return found;
}
