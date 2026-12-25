// Gets files into the account's own folder in our file storage, in three ways, with their covers.
// (One function for all: Vercel's free plan allows 12 per deployment.)
//
// 1. POST { account, url, use: "post" | "story" | "youtube" } copies a file from a
//    Google Drive share link → { file: { url, type } }
// 2. POST { account, contentType, size } lets the browser upload one photo or video straight
//    to storage → { put, url }: send the file to `put` within the hour; `url` is its address.
// 3. POST { account, again: [post ids] } gets back the files of a post that went out
//    → { files }, empty if they're gone everywhere.
// 4. POST { account, coverOf: url, image, seconds, width, height } keeps a small JPG (base64)
//    of a stored file → { cover }. { account, allowReading: true } lets browsers make one.
import { json, unauthorized } from "../lib/auth.js";
import { access } from "../lib/logins.js";
import { matchAccount } from "../lib/accounts.js";
import { copyFromDrive, isDriveLink } from "../lib/drive.js";
import { allowBrowsers, allowUpload, newKey, SETUP, uploadFolder, uploadsReady } from "../lib/files.js";
import { addCover, filesAgain } from "../lib/posts.js";

const NAMES = { "image/jpeg": "photo.jpg", "video/mp4": "video.mp4", "video/quicktime": "video.mov" };
const MAX = 500 * 1024 * 1024;

async function importFromDrive(acct, body) {
  if (!isDriveLink(body.url)) return json({ error: "That isn't a Google Drive link" }, 400);
  if (!uploadsReady()) return json({ error: "Google Drive links need file storage. " + SETUP }, 409);
  try {
    return json({ file: await copyFromDrive(body.url, uploadFolder(acct.id), body.use) });
  } catch (e) {
    if (!e.status) console.error("Drive import:", e);
    return json({ error: e.name === "TimeoutError" ? "Copying from Google Drive took too long. Try a smaller file, or upload it here." : e.status ? e.message : "The file couldn't be saved to Backblaze. Try again." }, e.status ?? 500);
  }
}

export async function POST(request) {
  try {
    const who = await access(request);
    if (!who) return unauthorized();
    const body = await request.json().catch(() => ({}));
    const acct = matchAccount(who.accounts, body.account);
    if (!acct) return json({ error: "Account not found" }, 404);
    if (body.coverOf) return json({ cover: await addCover(acct, String(body.coverOf), body.image, body) });
    if (body.allowReading) return json({ problem: uploadsReady() ? await allowBrowsers() : SETUP });
    if (body.again) return json({ files: await filesAgain(acct, [body.again].flat()) });
    if (body.url) return await importFromDrive(acct, body);
    if (!uploadsReady()) return json({ error: "File storage isn't connected yet. " + SETUP }, 409);
    const { contentType, size } = body;
    if (!Object.hasOwn(NAMES, contentType ?? "")) return json({ error: "Choose a JPG photo, or an MP4 or MOV video" }, 400);
    if (!Number.isInteger(size) || size < 1 || size > MAX) return json({ error: "The file can be up to 500 MB" }, 400);
    // Only a hint: the upload may still work, for example with a rule made by hand.
    const hint = await allowBrowsers();
    return json({ ...(await allowUpload(newKey(uploadFolder(acct.id), NAMES[contentType]), contentType, size)), ...(hint && { hint }) });
  } catch (e) {
    console.error("Upload:", e);
    return json({ error: e.message }, 500);
  }
}
