// Lets the browser upload a photo or video straight to Vercel Blob. This only
// hands out a short-lived permission for one file, in the account's own folder.
import { handleUpload } from "@vercel/blob/client";
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { uploadFolder, uploadsReady } from "../lib/posts.js";

export async function POST(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    if (!uploadsReady()) return json({ error: "File storage isn't connected yet" }, 409);
    const result = await handleUpload({
      request,
      body: await request.json(),
      onBeforeGenerateToken: async (pathname, accountId) => {
        const acct = matchAccount(who.accounts, accountId);
        if (!acct || !pathname.startsWith(uploadFolder(acct.id)) || pathname.includes("..")) throw new Error("You can't upload there");
        return { allowedContentTypes: ["image/jpeg", "video/mp4", "video/quicktime"], maximumSizeInBytes: 300 * 1024 * 1024, addRandomSuffix: true };
      },
    });
    return json(result);
  } catch (e) {
    return json({ error: e.message }, 400);
  }
}
