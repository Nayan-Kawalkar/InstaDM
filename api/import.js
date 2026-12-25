// Copies a file from a Google Drive share link into the account's own folder.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { copyFromDrive, isDriveLink } from "../lib/drive.js";
import { uploadFolder, uploadsReady } from "../lib/posts.js";

// POST { account, url, use: "post" | "story" | "youtube" } → { file: { url, type } }
export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const acct = matchAccount(who.accounts, body.account);
    if (!acct) return json({ error: "Account not found" }, 404);
    if (!isDriveLink(body.url)) return json({ error: "That isn't a Google Drive link" }, 400);
    if (!uploadsReady()) return json({ error: "Google Drive links need file storage. Connect Vercel Blob first (Storage → Create → Blob, Public access)." }, 409);
    return json({ file: await copyFromDrive(body.url, uploadFolder(acct.id), body.use) });
  } catch (e) {
    if (!e.status) console.error("Drive import:", e);
    return json({ error: e.name === "TimeoutError" ? "Copying from Google Drive took too long. Try a smaller file, or upload it here." : e.message }, e.status ?? 500);
  }
}
