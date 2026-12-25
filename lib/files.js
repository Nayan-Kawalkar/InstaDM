// File storage: a private Backblaze B2 bucket, through its S3-compatible API.
//
// Files have a fixed address, but nobody can open it without a signature. We sign
// short-lived links when Instagram, YouTube or a signed-in browser needs a file.
//   posts/<account>/…      photos and videos to publish, deleted 24 hours after posting,
//                         each with a small picture of it (….cover.jpg) for the lists
//   resources/<account>/…  files given out in auto-DMs, opened through /files/… on our site
import crypto from "node:crypto";

// Amazon's library is big and most requests never touch a file, so it's loaded on first use.
const s3 = () => import("@aws-sdk/client-s3");

export const SETUP = "In Vercel, add B2_ENDPOINT, B2_BUCKET, B2_KEY_ID and B2_APPLICATION_KEY from Backblaze, then redeploy.";
const HOUR = 3600;

function config() {
  const [endpoint, bucket, id, key] = ["B2_ENDPOINT", "B2_BUCKET", "B2_KEY_ID", "B2_APPLICATION_KEY"].map((k) => process.env[k]?.trim());
  // Backblaze shows the endpoint without https://
  const [, host, region] = endpoint?.match(/^(?:https:\/\/)?(s3\.([a-z0-9-]+)\.backblazeb2\.com)\/?$/i) ?? [];
  return host && bucket && id && key ? { host: host.toLowerCase(), region: region.toLowerCase(), bucket, id, key } : null;
}
export const uploadsReady = () => Boolean(config());

let made;
function storage() {
  const c = config();
  if (!c) throw new Error("File storage isn't connected. " + SETUP);
  return { ...c, name: JSON.stringify(c) };
}
async function connect() {
  const c = storage(), { name } = c;
  if (made?.name !== name) {
    const [{ S3Client }, { FetchHttpHandler }] = await Promise.all([s3(), import("@smithy/fetch-http-handler")]);
    const client = new S3Client({
      region: c.region, endpoint: "https://" + c.host, forcePathStyle: true,
      credentials: { accessKeyId: c.id, secretAccessKey: c.key },
      // Extra checksums are an Amazon feature that other storage may refuse.
      requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
      requestHandler: new FetchHttpHandler({ requestTimeout: 60_000 }),
    });
    made = { ...c, client };
  }
  return made;
}
const run = async (make, input) => {
  const [{ client }, lib] = await Promise.all([connect(), s3()]);
  return client.send(new lib[make](input));
};

// ---------- addresses ----------
export const uploadFolder = (acctId) => `posts/${acctId}/`;
export const resourceFolder = (acctId) => `resources/${acctId}/`;
/** A new file's place: the random part keeps names apart and links unguessable. */
export const newKey = (folder, name) => `${folder}${crypto.randomBytes(9).toString("hex")}/${name}`;

const urlOf = (key) => {
  const { host, bucket } = storage();
  return `https://${host}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
};
/** The file behind one of our addresses, or null if it's someone else's address. */
export function keyOf(url) {
  const c = config();
  if (!c || !URL.canParse(url)) return null;
  const u = new URL(url), start = `/${c.bucket}/`;
  if (u.protocol !== "https:" || u.host !== c.host || !u.pathname.startsWith(start)) return null;
  try {
    return decodeURIComponent(u.pathname.slice(start.length));
  } catch {
    return null;
  }
}
export const isUpload = (url, acctId) => Boolean(keyOf(url)?.startsWith(uploadFolder(acctId)));

/** A link that opens the file for a while. */
export const signedLink = async (key, { hours = 1, head = false } = {}) => {
  const [{ client, bucket }, { GetObjectCommand, HeadObjectCommand }, { getSignedUrl }] = await Promise.all([connect(), s3(), import("@aws-sdk/s3-request-presigner")]);
  return getSignedUrl(client, new (head ? HeadObjectCommand : GetObjectCommand)({ Bucket: bucket, Key: key }), { expiresIn: hours * HOUR });
};
/** For Instagram and YouTube: signs the account's own uploads and leaves other links alone. */
export const openLink = async (url, acctId, options) => (isUpload(url, acctId) ? signedLink(keyOf(url), options) : url);

// ---------- covers ----------
const COVER = ".cover.jpg";
/** The address of the file that a cover belongs to, or the same address for anything else. */
export const withoutCover = (url) => (url.endsWith(COVER) ? url.slice(0, -COVER.length) : url);
export const saveCover = async (url, bytes) => void (await run("PutObjectCommand", { Bucket: storage().bucket, Key: keyOf(url) + COVER, Body: bytes, ContentType: "image/jpeg" }));
/** The cover's bytes, or null. */
export async function readCover(key) {
  const res = await fetch(await signedLink(key + COVER), { signal: AbortSignal.timeout(15_000) });
  return res.ok ? res.arrayBuffer() : null;
}

// ---------- uploading ----------
/** Permission to upload one file, of exactly this type and size, within the hour. */
export async function allowUpload(key, contentType, size) {
  const [{ client, bucket }, { PutObjectCommand }, { getSignedUrl }] = await Promise.all([connect(), s3(), import("@aws-sdk/s3-request-presigner")]);
  const put = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }), {
    expiresIn: HOUR, signableHeaders: new Set(["host", "content-type", "content-length"]),
  });
  return { put, url: urlOf(key) };
}

/** Saves a file as it arrives, in pieces. If it breaks off, nothing is kept. */
export async function saveStream(key, body, contentType) {
  const [{ client, bucket }, { Upload }] = await Promise.all([connect(), import("@aws-sdk/lib-storage")]);
  await new Upload({ client, params: { Bucket: bucket, Key: key, Body: body, ContentType: contentType }, partSize: 10 * 1024 * 1024, queueSize: 3 }).done();
  return urlOf(key);
}

// Reading is for making a cover from a file that's only in storage.
// Browsers may only upload if the bucket's rules (CORS) say so. Backblaze's website only offers
// a rule for downloads, and rules made there can't be changed through the S3 API. So this uses
// Backblaze's own API. The signature protects the bucket, so the rule can allow every site.
const RULE = { corsRuleName: "instadm-uploads", allowedOrigins: ["*"], allowedOperations: ["s3_put", "s3_get"], allowedHeaders: ["*"], maxAgeSeconds: 3600 };
async function native(url, token, body) {
  const res = await fetch(url, { ...(body && { method: "POST", body: JSON.stringify(body) }), headers: { Authorization: token }, signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message ?? `Backblaze answered ${res.status}`), { code: data.code });
  return data;
}
let browserReady = "";
/** Adds that rule once, next to any others. Returns what's wrong if it can't. */
export async function allowBrowsers() {
  const { name, bucket, id, key } = storage();
  if (browserReady === name) return null;
  try {
    const { accountId, authorizationToken: token, apiInfo } = await native("https://api.backblazeb2.com/b2api/v4/b2_authorize_account", "Basic " + Buffer.from(`${id}:${key}`).toString("base64"));
    const { apiUrl, allowed } = apiInfo.storageApi;
    const found = (await native(`${apiUrl}/b2api/v4/b2_list_buckets`, token, { accountId, bucketName: bucket })).buckets?.[0];
    if (!found) return "Backblaze has no bucket with that name. Check B2_BUCKET in Vercel, then redeploy.";
    const rules = found.corsRules ?? [];
    const can = (what) => rules.some((r) => r.allowedOperations?.includes(what) && r.allowedOrigins?.some((o) => o === "*" || o === "https"));
    if (!can("s3_put") || (!can("s3_get") && allowed.capabilities.includes("writeBuckets"))) {
      if (!allowed.capabilities.includes("writeBuckets")) return "Your Backblaze key can't switch on browser uploads. Make a key with Read and Write access to all buckets, put it in Vercel (B2_KEY_ID and B2_APPLICATION_KEY), then redeploy.";
      await native(`${apiUrl}/b2api/v4/b2_update_bucket`, token, { accountId, bucketId: found.bucketId, corsRules: [...rules.filter((r) => r.corsRuleName !== RULE.corsRuleName), RULE], ifRevisionIs: found.revision });
    }
    browserReady = name;
    return null;
  } catch (e) {
    console.error("Bucket upload rules:", e.code, e.message);
    return e.code === "bad_auth_token" || e.code === "unauthorized" ? "Backblaze didn't accept the key for the bucket's settings: " + e.message : "InstaDM couldn't switch on browser uploads for the bucket: " + e.message;
  }
}

// ---------- listing and deleting ----------
export async function listFiles(prefix) {
  const { bucket } = storage(), files = [];
  let next;
  do {
    const page = await run("ListObjectsV2Command", { Bucket: bucket, Prefix: prefix, ContinuationToken: next });
    files.push(...(page.Contents ?? []).map((f) => ({ key: f.Key, url: urlOf(f.Key), size: f.Size, uploadedAt: +f.LastModified })));
    next = page.IsTruncated ? page.NextContinuationToken : null;
  } while (next);
  return files;
}

/** A stored file's size in bytes, or null if it isn't there. */
export async function sizeOf(url) {
  try {
    return (await run("HeadObjectCommand", { Bucket: storage().bucket, Key: keyOf(url) })).ContentLength;
  } catch (e) {
    if (e.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

/** Deletes files for good, with their covers. B2 keeps old versions, so each version is removed by its id. */
export async function removeFiles(urls) {
  const { bucket } = storage();
  for (const key of new Set(urls.map(keyOf).filter(Boolean))) {
    const found = await run("ListObjectVersionsCommand", { Bucket: bucket, Prefix: key });
    for (const v of [...(found.Versions ?? []), ...(found.DeleteMarkers ?? [])]) {
      if (v.Key === key || v.Key === key + COVER) await run("DeleteObjectCommand", { Bucket: bucket, Key: v.Key, VersionId: v.VersionId });
    }
  }
}
