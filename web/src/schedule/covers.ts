// Small cover pictures (about 30 KB) for stored photos and videos, so lists never open the
// real file. A cover is made from the file on this computer while it uploads. Files that
// came another way (Google Drive, Claude) are opened once, and the cover is kept for good.
import { api } from "../api";
import type { PostFile } from "./types";

type Facts = Partial<Pick<PostFile, "seconds" | "width" | "height" | "size">>;
export interface Look { facts: Facts; image?: string }
const WIDTH = 400, WAIT = 2 * 3600_000; // storage may only be at its daily limit

/** posts/<account>/… for one of our stored files, or null. */
const keyOf = (url: string) => {
  const key = url.match(/^https:\/\/s3\.[a-z0-9-]+\.backblazeb2\.com\/[^/]+\/(posts\/.+)$/)?.[1];
  return key ? decodeURIComponent(key) : null;
};
// Files added in this tab, still on this computer: shown from here instead of downloaded.
const here = new Map<string, string>();
const made = new Map<string, string>();
export const keepHere = (url: string, file: Blob, image?: string) => {
  here.set(url, URL.createObjectURL(file));
  if (image) made.set(url, image);
};

/** Where to open the real file. Stored files are private: the site opens them for signed-in people. */
export const viewable = (url: string) => {
  const key = keyOf(url);
  return here.get(url) ?? (key ? `/api/media?file=${encodeURIComponent(key)}` : url);
};
/** A small picture of it, if there is one. Photos from elsewhere are their own. */
export const coverOf = (f: PostFile) => {
  const key = keyOf(f.url);
  return made.get(f.url) ?? (key ? (f.cover ? `/api/media?cover=${encodeURIComponent(key)}` : undefined) : f.type === "image" ? f.url : undefined);
};

function shrink(from: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement("canvas"), scale = Math.min(1, WIDTH / width);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(from, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/jpeg", 0.72);
  } catch {
    return undefined; // from a site that doesn't allow it
  }
}

/** Size, length and a cover. For a video, only its start is read. Empty if this browser can't open it. */
export const look = (src: string, type: PostFile["type"], { cors = false, at = 0.5 } = {}) =>
  new Promise<Look>((done) => {
    let facts: Facts = {};
    const el = type === "image" ? new Image() : document.createElement("video");
    const end = (image?: string) => {
      clearTimeout(timer);
      done({ facts, image });
      if (el instanceof HTMLVideoElement) { el.onerror = null; el.removeAttribute("src"); el.load(); } // stops the download
    };
    const timer = setTimeout(() => end(), 20_000);
    if (cors) el.crossOrigin = "anonymous";
    el.onerror = () => end();
    if (el instanceof HTMLImageElement) {
      el.onload = () => {
        facts = { width: el.naturalWidth, height: el.naturalHeight };
        end(shrink(el, el.naturalWidth, el.naturalHeight));
      };
    } else {
      el.muted = true;
      el.playsInline = true;
      el.preload = "metadata";
      el.onloadedmetadata = () => {
        facts = { ...(Number.isFinite(el.duration) && { seconds: el.duration }), ...(el.videoWidth && { width: el.videoWidth, height: el.videoHeight }) };
        if (!el.videoWidth) return end();
        el.currentTime = Math.min(at, (el.duration || 1) / 2);
      };
      el.onseeked = () => end(shrink(el, el.videoWidth, el.videoHeight));
    }
    el.src = src;
  });

const START = 1536 * 1024, INDEX = 2 * 1024 * 1024;
async function part(src: string, from: number, length: number) {
  const res = await fetch(src, { headers: { Range: `bytes=${from}-${from + length - 1}` }, signal: AbortSignal.timeout(30_000) });
  if (res.status !== 206) {
    void res.body?.cancel(); // the whole file, or a refusal
    throw new Error("No parts");
  }
  return res.arrayBuffer();
}
/** The start of a stored MP4 or MOV, enough for its first picture. Left alone, a browser
    downloads far more. The file's index comes first or last; the rest is left empty. */
async function startOf(src: string) {
  const head = await part(src, 0, START), view = new DataView(head);
  let at = 0;
  while (at + 16 <= head.byteLength) {
    const short = view.getUint32(at), size = short === 1 ? Number(view.getBigUint64(at + 8)) : short;
    if (String.fromCharCode(...new Uint8Array(head, at + 4, 4)) === "moov") return at + size <= head.byteLength ? new Blob([head]) : new Blob([head, await part(src, head.byteLength, INDEX)]);
    if (size < 8) break;
    at += size;
  }
  if (at <= head.byteLength || at > 1024 ** 3) throw new Error("Not a video we can read");
  return new Blob([head, new Uint8Array(at - head.byteLength), await part(src, at, INDEX)]);
}
async function lookInStorage(f: PostFile): Promise<Look> {
  if (f.type === "image") return look(viewable(f.url), "image", { cors: true });
  let src = "";
  try {
    src = URL.createObjectURL(await startOf(viewable(f.url)));
    return await look(src, "video", { at: 0.2 });
  } catch {
    return { facts: {} };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Keeps a cover next to the file. False if that didn't work: the next visit tries again. */
export const saveCover = (account: string, url: string, { facts, image }: Look) =>
  api<{ cover: boolean }>("/api/upload", { body: { account, coverOf: url, image: image?.split(",")[1], ...facts } }).then((r) => r.cover, () => false);

// ---------- files without a cover ----------
const FAILED = "instadm-no-cover";
const failed = (): Record<string, number> => {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(FAILED) ?? "{}") as Record<string, number>).filter(([, at]) => at > Date.now() - WAIT));
  } catch {
    return {};
  }
};
const working = new Map<string, Promise<Partial<PostFile>>>();
let line: Promise<unknown> = Promise.resolve(), asked = false;

/** Opens a stored file once to make its cover, one file at a time. Not again for two hours if it can't. */
export function makeCover(f: PostFile): Promise<Partial<PostFile>> {
  const key = keyOf(f.url);
  if (!key || f.cover || failed()[key]) return Promise.resolve({});
  const make = async () => {
    const seen = await lookInStorage(f);
    if (seen.image) made.set(f.url, seen.image);
    else {
      try { localStorage.setItem(FAILED, JSON.stringify({ ...failed(), [key]: Date.now() })); } catch { /* private window */ }
      // Storage may not let this page read files yet. Allowed now, it works next time.
      if (!asked) void api("/api/upload", { body: { account: key.split("/")[1], allowReading: true } }).catch(() => {});
      asked = true;
    }
    const cover = Boolean(seen.image || seen.facts.width) && (await saveCover(key.split("/")[1], f.url, seen));
    return { ...seen.facts, ...(cover && { cover }) };
  };
  if (!working.has(f.url)) {
    const job = line.then(make);
    line = job.catch(() => {});
    working.set(f.url, job);
  }
  return working.get(f.url)!;
}

/** What the form needs to check a file. */
export async function factsOf(f: PostFile): Promise<Partial<PostFile>> {
  const facts = await makeCover(f);
  return facts.width || keyOf(f.url) ? facts : (await look(viewable(f.url), f.type)).facts;
}
