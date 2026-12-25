// Your posts, with their numbers. ?platform=youtube gives the connected channel's videos.
//
// Also opens stored files, by sending the visitor on to a short-lived link:
//   /files/<account>/<random>/<name>  a resource from an auto-DM, for anyone with the link
//   ?file=posts/<account>/…           a photo or video waiting to be posted, signed-in only
//   ?cover=posts/<account>/…          its small picture, which browsers keep
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { readCover, resourceFolder, signedLink, uploadFolder, uploadsReady } from "../lib/files.js";
import { getMedia } from "../lib/instagram.js";
import { matchAccount } from "../lib/accounts.js";
import { getVideos } from "../lib/youtube.js";

const goTo = async (key, cache) => new Response(null, { status: 302, headers: { Location: await signedLink(key), "Cache-Control": cache } });
const notFound = () => new Response("This file isn't available anymore.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(request) {
  try {
    const url = new URL(request.url), q = url.searchParams;
    // Vercel may show us the address before or after its rewrite.
    const resource = url.pathname.startsWith("/files/") ? decodeURIComponent(url.pathname.slice(7)) : q.get("resource");
    if (resource) return uploadsReady() && /^[^/]+\/[0-9a-f]{18}\/[\w.-]+$/.test(resource) ? await goTo(resourceFolder(resource.split("/")[0]) + resource.split("/").slice(1).join("/"), "no-store") : notFound();

    const who = await access(request);
    if (!who) return unauthorized();
    const mine = (key) => uploadsReady() && !key.includes("..") && who.accounts.some((a) => key.startsWith(uploadFolder(a.id)));
    const cover = q.get("cover");
    if (cover) {
      const image = mine(cover) && (await readCover(cover));
      return image ? new Response(image, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" } }) : notFound();
    }
    const file = q.get("file");
    if (file) return mine(file) ? await goTo(file, "private, max-age=1800") : notFound();

    const after = q.get("after") ?? undefined;
    const acct = matchAccount(who.accounts, q.get("account"));
    if (!acct) return json({ error: "Account not found" }, 404);
    const r = q.get("platform") === "youtube" ? await getVideos(acct.id, after) : await getMedia(acct, { after, limit: 30 });
    return json(r, r.ok ? 200 : 502);
  } catch (e) {
    return json({ error: e.message }, 502);
  }
}
