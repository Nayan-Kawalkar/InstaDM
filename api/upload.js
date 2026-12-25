// Gets files into the account's own folder in Vercel Blob, in two ways.
// (One function for both: Vercel's free plan allows 12 per deployment.)
//
// 1. POST { account, url, use: "post" | "story" | "youtube" } copies a file from a
//    Google Drive share link → { file: { url, type } }
// 2. Anything else lets the browser upload a photo or video straight to Vercel Blob. This only
// hands out a short-lived permission for one file, in the account's own folder.
import { handleUpload } from "@vercel/blob/client";
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { copyFromDrive, isDriveLink } from "../lib/drive.js";
import { uploadFolder, uploadsReady } from "../lib/posts.js";

async function importFromDrive(who, body) {
  const acct = matchAccount(who.accounts, body.account);
  if (!acct) return json({ error: "Account not found" }, 404);
  if (!isDriveLink(body.url)) return json({ error: "That isn't a Google Drive link" }, 400);
  if (!uploadsReady()) return json({ error: "Google Drive links need file storage. Connect Vercel Blob first (Storage → Create → Blob, Public access)." }, 409);
  try {
    return json({ file: await copyFromDrive(body.url, uploadFolder(acct.id), body.use) });
  } catch (e) {
    if (!e.status) console.error("Drive import:", e);
    return json({ error: e.name === "TimeoutError" ? "Copying from Google Drive took too long. Try a smaller file, or upload it here." : e.message }, e.status ?? 500);
  }
}

export async function POST(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const body = await request.json().catch(() => ({}));
    if (body.url) return await importFromDrive(who, body);
    if (!uploadsReady()) return json({ error: "File storage isn't connected yet" }, 409);
    const result = await handleUpload({
      request,
      body,
      onBeforeGenerateToken: async (pathname, accountId) => {
        const acct = matchAccount(who.accounts, accountId);
        if (!acct || !pathname.startsWith(uploadFolder(acct.id)) || pathname.includes("..")) throw new Error("You can't upload there");
        return { allowedContentTypes: ["image/jpeg", "video/mp4", "video/quicktime"], maximumSizeInBytes: 500 * 1024 * 1024, addRandomSuffix: true };
      },
    });
    return json(result);
  } catch (e) {
    return json({ error: e.message }, 400);
  }
}
