// Vercel runs this every 15 minutes (see "schedules" in vercel.json). It has no
// public address, and running it an extra time does no harm.
import { handleSchedule } from "@vercel/schedules";
import { renewTokens } from "../lib/instagram-login.js";
import { tick } from "../lib/posts.js";

export const POST = handleSchedule(async () => {
  if (process.env.VERCEL_ENV === "preview") return; // only the live site posts
  await tick();
  await renewTokens().catch((e) => console.error("Renewing tokens:", e));
});
