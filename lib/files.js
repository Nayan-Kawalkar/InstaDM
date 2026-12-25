// File storage: a private Backblaze B2 bucket, through its S3-compatible API.
//
// Files have a fixed address, but nobody can open it without a signature. We sign
// short-lived links when Instagram, YouTube or a signed-in browser needs a file.
//   posts/<account>/…      photos and videos to publish, deleted once posted
//   resources/<account>/…  files given out in auto-DMs, opened through /files/… on our site
import crypto from "node:crypto";
import { DeleteObjectCommand, GetBucketCorsCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, ListObjectVersionsCommand, PutBucketCorsCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { FetchHttpHandler } from "@smithy/fetch-http-handler";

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
  const name = JSON.stringify(c);
  if (made?.name !== name) {
    const client = new S3Client({
      region: c.region, endpoint: "https://" + c.host, forcePathStyle: true,
      credentials: { accessKeyId: c.id, secretAccessKey: c.key },
      // Extra checksums are an Amazon feature that other storage may refuse.
      requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
      requestHandler: new FetchHttpHandler({ requestTimeout: 60_000 }),
    });
    made = { ...c, name, client };
  }
  return made;
}
const run = (command) => storage().client.send(command);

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
export const signedLink = (key, { hours = 1, head = false } = {}) => {
  const { client, bucket } = storage();
  return getSignedUrl(client, new (head ? HeadObjectCommand : GetObjectCommand)({ Bucket: bucket, Key: key }), { expiresIn: hours * HOUR });
};
/** For Instagram and YouTube: signs the account's own uploads and leaves other links alone. */
export const openLink = async (url, acctId, options) => (isUpload(url, acctId) ? signedLink(keyOf(url), options) : url);

// ---------- uploading ----------
/** Permission to upload one file, of exactly this type and size, within the hour. */
export async function allowUpload(key, contentType, size) {
  const { client, bucket } = storage();
  const put = await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }), {
    expiresIn: HOUR, signableHeaders: new Set(["host", "content-type", "content-length"]),
  });
  return { put, url: urlOf(key) };
}

/** Saves a file as it arrives, in pieces. If it breaks off, nothing is kept. */
export async function saveStream(key, body, contentType) {
  const { client, bucket } = storage();
  await new Upload({ client, params: { Bucket: bucket, Key: key, Body: body, ContentType: contentType }, partSize: 10 * 1024 * 1024, queueSize: 3 }).done();
  return urlOf(key);
}

// Browsers may only upload if the bucket's rules (CORS) say so. The signature is what
// protects the bucket, so the rule can allow every site.
const RULE = { ID: "instadm-uploads", AllowedMethods: ["PUT"], AllowedOrigins: ["*"], AllowedHeaders: ["*"], MaxAgeSeconds: 3600 };
let browserReady = "";
/** Sets that rule once. Returns what's wrong if the key isn't allowed to. */
export async function allowBrowsers() {
  const { name, bucket } = storage();
  if (browserReady === name) return null;
  let rules = [];
  try {
    rules = (await run(new GetBucketCorsCommand({ Bucket: bucket }))).CORSRules ?? [];
  } catch (e) {
    if (e.name !== "NoSuchCORSConfiguration") return corsProblem(e); // unknown rules must not be overwritten
  }
  try {
    if (!rules.some((r) => r.AllowedMethods?.includes("PUT") && r.AllowedOrigins?.includes("*"))) {
      const command = new PutBucketCorsCommand({ Bucket: bucket, CORSConfiguration: { CORSRules: [...rules, RULE] } });
      // This request must carry a checksum: use the classic one, which all S3 storage knows.
      command.middlewareStack.add((next) => (args) => {
        const h = args.request.headers;
        for (const k of Object.keys(h)) if (/^x-amz-(sdk-)?checksum/i.test(k)) delete h[k];
        h["content-md5"] = crypto.createHash("md5").update(args.request.body).digest("base64");
        return next(args);
      }, { step: "build", priority: "low" });
      await run(command);
    }
    browserReady = name;
    return null;
  } catch (e) {
    return corsProblem(e);
  }
}
function corsProblem(e) {
  console.error("Bucket upload rules:", e.name, e.message);
  return /InvalidAccessKeyId|SignatureDoesNotMatch/.test(e.name)
    ? "Backblaze didn't accept the key. Check B2_KEY_ID and B2_APPLICATION_KEY in Vercel, then redeploy."
    : e.name === "NoSuchBucket" ? "Backblaze has no bucket with that name. Check B2_BUCKET and B2_ENDPOINT in Vercel, then redeploy."
      : "InstaDM couldn't switch on browser uploads for the bucket. The Backblaze key needs Read and Write access to all buckets, at least for the first upload.";
}

// ---------- listing and deleting ----------
export async function listFiles(prefix) {
  const { bucket } = storage(), files = [];
  let next;
  do {
    const page = await run(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: next }));
    files.push(...(page.Contents ?? []).map((f) => ({ key: f.Key, url: urlOf(f.Key), size: f.Size, uploadedAt: +f.LastModified })));
    next = page.IsTruncated ? page.NextContinuationToken : null;
  } while (next);
  return files;
}

/** Deletes files for good. B2 keeps old versions, so each version is removed by its id. */
export async function removeFiles(urls) {
  const { bucket } = storage();
  for (const key of new Set(urls.map(keyOf).filter(Boolean))) {
    const found = await run(new ListObjectVersionsCommand({ Bucket: bucket, Prefix: key }));
    for (const v of [...(found.Versions ?? []), ...(found.DeleteMarkers ?? [])]) {
      if (v.Key === key) await run(new DeleteObjectCommand({ Bucket: bucket, Key: key, VersionId: v.VersionId }));
    }
  }
}
