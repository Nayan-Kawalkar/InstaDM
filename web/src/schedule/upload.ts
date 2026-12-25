// Gets a photo or video ready for Instagram and uploads it.
import { api } from "../api";
import { keepHere, look, saveCover, type Look } from "./covers";
import type { PostFile } from "./types";

const MB = 1024 * 1024;
const MAX_WIDTH = 1440;
// Instagram only takes feed photos between 4:5 (tall) and 1.91:1 (wide).
const TALLEST = 4 / 5;
const WIDEST = 1.91;

export type Use = "post" | "story" | "youtube";

export class FileProblem extends Error {}

/** Instagram only accepts JPEG, so other photos are converted here. */
async function photo(file: File, story: boolean): Promise<Blob> {
  let img: ImageBitmap;
  try {
    img = await createImageBitmap(file);
  } catch {
    throw new FileProblem(`${file.name}: this browser can't open that photo. Save it as JPG or PNG first.`);
  }
  const ratio = img.width / img.height;
  const fits = story || (ratio >= TALLEST - 0.005 && ratio <= WIDEST + 0.005);
  if (fits && file.type === "image/jpeg" && img.width <= MAX_WIDTH && file.size < 8 * MB) return file;

  // Too tall or too wide: add white borders instead of cutting anything off.
  const target = fits ? ratio : ratio < TALLEST ? TALLEST : WIDEST;
  const box = ratio < target ? { w: img.height * target, h: img.height } : { w: img.width, h: img.width / target };
  const scale = Math.min(1, MAX_WIDTH / box.w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(box.w * scale);
  canvas.height = Math.round(box.h * scale);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "white";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, ((box.w - img.width) / 2) * scale, ((box.h - img.height) / 2) * scale, img.width * scale, img.height * scale);
  const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  if (!out) throw new FileProblem(`${file.name}: couldn't convert that photo. Try another one.`);
  return out;
}

async function lookAt(file: Blob, type: PostFile["type"]): Promise<Look> {
  const url = URL.createObjectURL(file);
  try {
    const { facts, image } = await look(url, type);
    return { facts: { size: file.size, ...facts }, image };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function checkVideo(file: File, use: Use) {
  const [size, length] = { story: [100, 60], post: [300, 900], youtube: [500, Infinity] }[use];
  if (!/\.(mp4|mov|m4v)$/i.test(file.name) && !["video/mp4", "video/quicktime"].includes(file.type)) throw new FileProblem(`${file.name}: use an MP4 or MOV video.`);
  if (file.size > size * MB) throw new FileProblem(`${file.name} is ${Math.round(file.size / MB)} MB. The limit is ${size} MB.`);
  const seen = await lookAt(file, "video"), s = seen.facts.seconds;
  if (use !== "youtube" && s !== undefined && s < 3) throw new FileProblem(`${file.name}: videos must be at least 3 seconds long.`);
  if (s !== undefined && s > length + 1) throw new FileProblem(`${file.name}: ${use === "story" ? "story videos can be up to 60 seconds" : "videos can be up to 15 minutes"}.`);
  return seen;
}

/** Sends the file straight to storage. (fetch can't report upload progress.) */
const send = (to: string, body: Blob, type: string, onProgress: (percent: number) => void, signal: AbortSignal, hint?: string) =>
  new Promise<void>((done, fail) => {
    const x = new XMLHttpRequest();
    x.open("PUT", to);
    x.setRequestHeader("Content-Type", type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? done() : fail(new Error(/cap_?exceeded|cap exceeded/i.test(x.responseText) ? "Your Backblaze account has reached its limit. Raise it in Backblaze under Caps & Alerts." : `Backblaze refused the file (${x.status}). Try again.`)));
    x.onerror = () => fail(new Error(hint ?? "the connection was lost. Check your internet and try again."));
    x.onabort = () => fail(new DOMException("Stopped", "AbortError"));
    signal.addEventListener("abort", () => x.abort(), { once: true });
    if (signal.aborted) return x.onabort!(new ProgressEvent("abort"));
    x.send(body);
  });

export async function uploadFile(file: File, accountId: string, use: Use, onProgress: (percent: number) => void, signal: AbortSignal): Promise<PostFile> {
  const video = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  if (!video && !file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) throw new FileProblem(`${file.name}: choose a photo or a video.`);
  if (use === "youtube" && !video) throw new FileProblem(`${file.name}: YouTube needs a video.`);
  const checked = video ? await checkVideo(file, use) : null;
  const body = video ? file : await photo(file, use === "story");
  const mov = /\.mov$/i.test(file.name) || file.type === "video/quicktime";
  const type = !video ? "image/jpeg" : mov ? "video/quicktime" : "video/mp4";
  const to = await api<{ put: string; url: string; hint?: string }>("/api/upload", { body: { account: accountId, contentType: type, size: body.size } });
  await send(to.put, body, type, onProgress, signal, to.hint);
  const seen = checked ?? (await lookAt(body, "image"));
  keepHere(to.url, body, seen.image);
  return { url: to.url, type: video ? "video" : "image", ...seen.facts, ...((await saveCover(accountId, to.url, seen)) && { cover: true }) };
}
