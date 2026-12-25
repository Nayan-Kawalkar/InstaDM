// Google Drive links. Drive doesn't let services like Instagram download from it,
// so the shared file is copied to our own file storage first. Posts that go out again
// get their files back from Instagram the same way.
import { newKey, saveStream } from "./files.js";

const MB = 1024 * 1024;
const problem = (message) => Object.assign(new Error(message), { status: 400 });
const NOT_SHARED = "Google Drive didn't give access to that file. In Drive, choose Share → General access → Anyone with the link, then try again.";

export function isDriveLink(link) {
  try {
    return ["drive.google.com", "docs.google.com", "drive.usercontent.google.com"].includes(new URL(link).hostname);
  } catch {
    return false;
  }
}

// The address of the file behind a share link, or null (a folder, for example).
export function driveDownload(link) {
  const u = new URL(link);
  const id = u.pathname.match(/\/d\/([\w-]{10,})/)?.[1] ?? (/folders/.test(u.pathname) ? null : u.searchParams.get("id"));
  if (!id || !/^[\w-]{10,}$/.test(id)) return null;
  const out = new URL("https://drive.usercontent.google.com/download");
  out.search = new URLSearchParams({ id, export: "download", confirm: "t" }); // confirm: skips the "too large to scan" page
  const key = u.searchParams.get("resourcekey"); // on links to older files
  if (key) out.searchParams.set("resourcekey", key);
  return out.href;
}

// What the file really is, from its first bytes. Drive's own label is often vague.
function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image", name: "photo.jpg", contentType: "image/jpeg" };
  const brand = b.toString("latin1", 4, 8) === "ftyp" ? b.toString("latin1", 8, 12) : null;
  if (!brand || /^(hei|hev|mif|msf|avi)/.test(brand)) return null; // HEIC and AVIF photos look alike
  return brand === "qt  " ? { type: "video", name: "video.mov", contentType: "video/quicktime" } : { type: "video", name: "video.mp4", contentType: "video/mp4" };
}

// Copies the file into `folder` and returns { url, type }.
export async function copyFromDrive(link, folder, use) {
  const from = driveDownload(link);
  if (!from) throw problem("That isn't a link to one file. In Drive, right-click the video → Share → Copy link.");
  const res = await fetch(from, { signal: AbortSignal.timeout(280_000) });
  if (!res.ok || !res.body || /text\/html/.test(res.headers.get("content-type") ?? "")) {
    const page = res.ok ? await res.text().catch(() => "") : "";
    if (!res.ok) await res.body?.cancel();
    throw problem(/quota/i.test(page) ? "Google Drive has paused downloads of that file because it was opened too often. Try again tomorrow, or upload the file here." : NOT_SHARED);
  }
  return keep(res, folder, use, "Google Drive");
}

/** Copies a photo or video of the account's own post, from the address Instagram gave for it. */
export async function copyFromInstagram(address, folder) {
  const res = await fetch(address, { signal: AbortSignal.timeout(200_000) });
  if (!res.ok || !res.body) throw problem("Instagram didn't give the file back");
  return keep(res, folder, "post", "Instagram");
}

// Saves a download into `folder`, once it's clear what it is.
async function keep(res, folder, use, source) {
  const reader = res.body.getReader();
  let head = Buffer.alloc(0);
  while (head.length < 12) {
    const { done, value } = await reader.read();
    if (done) break;
    head = Buffer.concat([head, value]);
  }
  const kind = sniff(head);
  const stop = async (message) => {
    await reader.cancel().catch(() => {});
    throw problem(message);
  };
  if (!kind) return stop("That file isn't an MP4 or MOV video, or a JPG photo. For other photos, use Choose files: they're converted for you.");
  const limit = kind.type === "image" ? 8 : use === "story" ? 100 : use === "youtube" ? 500 : 300;
  const tooBig = `That file is over ${limit} MB, the most you can use here.`;
  const size = Number(res.headers.get("content-length")) || 0;
  if (size > limit * MB) return stop(tooBig);

  // A copy that breaks off fails with the reason, and nothing is kept.
  let sent = head.length;
  const body = new ReadableStream({
    start: (c) => c.enqueue(new Uint8Array(head)),
    async pull(c) {
      const end = async (message) => {
        c.error(problem(message));
        await reader.cancel().catch(() => {});
      };
      const next = await reader.read().catch(() => null);
      if (!next || (next.done && size && sent !== size)) return end(source + " stopped sending the file. Try again.");
      if (next.done) return c.close();
      sent += next.value.length;
      if (sent > limit * MB) return end(tooBig);
      c.enqueue(next.value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return { url: await saveStream(newKey(folder, kind.name), body, kind.contentType), type: kind.type, size: sent };
}
