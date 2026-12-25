// Gets a photo or video ready for Instagram and uploads it.
import { upload } from "@vercel/blob/client";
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

const seconds = (file: File) =>
  new Promise<number | null>((done) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const end = (n: number | null) => {
      URL.revokeObjectURL(url);
      done(n);
    };
    v.preload = "metadata";
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => end(null); // this browser can't read it, but Instagram may
    v.src = url;
  });

async function checkVideo(file: File, use: Use) {
  const [size, length] = { story: [100, 60], post: [300, 900], youtube: [500, Infinity] }[use];
  if (!/\.(mp4|mov|m4v)$/i.test(file.name) && !["video/mp4", "video/quicktime"].includes(file.type)) throw new FileProblem(`${file.name}: use an MP4 or MOV video.`);
  if (file.size > size * MB) throw new FileProblem(`${file.name} is ${Math.round(file.size / MB)} MB. The limit is ${size} MB.`);
  const s = await seconds(file);
  if (use !== "youtube" && s !== null && s < 3) throw new FileProblem(`${file.name}: videos must be at least 3 seconds long.`);
  if (s !== null && s > length + 1) throw new FileProblem(`${file.name}: ${use === "story" ? "story videos can be up to 60 seconds" : "videos can be up to 15 minutes"}.`);
}

export async function uploadFile(file: File, accountId: string, use: Use, onProgress: (percent: number) => void, signal: AbortSignal): Promise<PostFile> {
  const video = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  if (!video && !file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) throw new FileProblem(`${file.name}: choose a photo or a video.`);
  if (use === "youtube" && !video) throw new FileProblem(`${file.name}: YouTube needs a video.`);
  if (video) await checkVideo(file, use);
  const body = video ? file : await photo(file, use === "story");
  const mov = /\.mov$/i.test(file.name) || file.type === "video/quicktime";
  const [name, contentType] = !video ? ["photo.jpg", "image/jpeg"] : mov ? ["video.mov", "video/quicktime"] : ["video.mp4", "video/mp4"];
  const r = await upload(`posts/${accountId}/${name}`, body, {
    access: "public", // Instagram downloads it from this link; the name is random
    handleUploadUrl: "/api/upload",
    clientPayload: accountId,
    contentType,
    multipart: body.size > 20 * MB,
    onUploadProgress: (p) => onProgress(p.percentage),
    abortSignal: signal,
  });
  return { url: r.url, type: video ? "video" : "image" };
}
