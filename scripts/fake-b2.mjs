// A stand-in for a private Backblaze B2 bucket, for the tests. Like the real one it
// refuses unsigned requests and wrong sizes, and keeps old versions until each is deleted.
Object.assign(process.env, { B2_ENDPOINT: "s3.us-west-004.backblazeb2.com", B2_BUCKET: "insta-test", B2_KEY_ID: "key1", B2_APPLICATION_KEY: "b2-secret" });
export const ADDRESS = "https://s3.us-west-004.backblazeb2.com/insta-test/";
export const HOST = "s3.us-west-004.backblazeb2.com";
/** files: key → { bytes, type, at }; denyCors: the key may not change the bucket's rules */
export const b2 = { files: new Map(), versions: [], saved: [], deleted: [], cors: [], corsSet: 0, denyCors: false, parts: new Map(), aborted: 0 };
const xml = (s, status = 200) => new Response(`<?xml version="1.0" encoding="UTF-8"?>${s}`, { status, headers: { "content-type": "application/xml" } });
const error = (code, status) => xml(`<Error><Code>${code}</Code><Message>${code}</Message></Error>`, status);
let n = 0;
const keep = (key, bytes, type, at = Date.now()) => { b2.files.set(key, { bytes, type, at }); b2.versions.push({ key, id: "v" + ++n }); b2.saved.push(key); };
export const putFile = keep;

export const isB2 = (host) => host.endsWith("backblazeb2.com");
// Backblaze's own API, used for the bucket's browser rules.
async function nativeB2(r, u) {
  const auth = r.headers.get("authorization"), J = (o, status = 200) => Response.json(o, { status }), what = u.pathname.split("/").at(-1);
  if (what === "b2_authorize_account") return auth === "Basic " + Buffer.from("key1:b2-secret").toString("base64") ? J({ accountId: "acc", authorizationToken: "tok", apiInfo: { storageApi: { apiUrl: "https://api004.backblazeb2.com", allowed: { capabilities: ["listBuckets", "writeFiles", ...(b2.denyCors ? [] : ["writeBuckets"])] } } } }) : J({ code: "unauthorized", message: "invalid key" }, 401);
  const body = await r.json();
  if (auth !== "tok" || body.accountId !== "acc") return J({ code: "bad_auth_token", message: "no" }, 401);
  if (what === "b2_list_buckets") return J({ buckets: body.bucketName === "insta-test" ? [{ bucketId: "b1", bucketName: "insta-test", corsRules: b2.cors, revision: 7 }] : [] });
  if (what !== "b2_update_bucket" || b2.denyCors || body.bucketId !== "b1" || body.ifRevisionIs !== 7) return J({ code: "bad_request", message: "no" }, 400);
  b2.cors = body.corsRules; b2.corsSet++;
  return J({});
}

export async function fakeB2(input, init) {
  const r = input instanceof Request ? input : new Request(input, init), u = new URL(r.url), q = u.searchParams;
  if (u.host !== HOST) return nativeB2(r, u);
  const signed = q.get("X-Amz-Signature"), key = decodeURIComponent(u.pathname.split("/").slice(2).join("/")), method = r.method;
  if (!u.pathname.startsWith("/insta-test/") || (!signed && !/^AWS4-HMAC/.test(r.headers.get("authorization") ?? ""))) return error("AccessDenied", 403);
  if ([...r.headers.keys()].some((h) => h.startsWith("x-amz-checksum") || h === "x-amz-sdk-checksum-algorithm")) return error("InvalidRequest", 400);
  if (signed && q.get("x-id") !== ({ GET: "GetObject", PUT: "PutObject" }[method] ?? null)) return error("SignatureDoesNotMatch", 403);
  if (method === "GET" && q.has("versions")) return xml(`<ListVersionsResult>${b2.versions.filter((v) => v.key.startsWith(q.get("prefix"))).map((v) => `<Version><Key>${v.key}</Key><VersionId>${v.id}</VersionId></Version>`).join("")}</ListVersionsResult>`);
  if (method === "GET" && q.has("list-type")) {
    const all = [...b2.files].filter(([k]) => k.startsWith(q.get("prefix"))), from = Number(q.get("continuation-token") ?? 0), more = all.length > from + 2; // tiny pages
    return xml(`<ListBucketResult><IsTruncated>${more}</IsTruncated>${more ? `<NextContinuationToken>${from + 2}</NextContinuationToken>` : ""}${all.slice(from, from + 2).map(([k, f]) => `<Contents><Key>${k}</Key><Size>${f.bytes.length}</Size><LastModified>${new Date(f.at).toISOString()}</LastModified></Contents>`).join("")}</ListBucketResult>`);
  }
  if (method === "POST" && q.has("uploads")) { const id = "up" + ++n; b2.parts.set(id, { key, type: r.headers.get("content-type"), parts: [] }); return xml(`<InitiateMultipartUploadResult><UploadId>${id}</UploadId></InitiateMultipartUploadResult>`); }
  const up = b2.parts.get(q.get("uploadId"));
  if (up && method === "PUT") { up.parts[q.get("partNumber") - 1] = Buffer.from(await r.arrayBuffer()); return new Response(null, { headers: { etag: '"e"' } }); }
  if (up && method === "POST") { keep(key, Buffer.concat(up.parts), up.type); return xml(`<CompleteMultipartUploadResult><Key>${key}</Key><ETag>"e"</ETag></CompleteMultipartUploadResult>`); }
  if (up && method === "DELETE") { b2.aborted++; return new Response(null, { status: 204 }); }
  if (method === "PUT") { keep(key, Buffer.from(await r.arrayBuffer()), r.headers.get("content-type")); return new Response(null, { headers: { etag: '"e"' } }); }
  if (method === "DELETE") {
    b2.versions = b2.versions.filter((v) => v.id !== q.get("versionId"));
    if (!b2.versions.some((v) => v.key === key)) { b2.files.delete(key); b2.deleted.push(key); }
    return new Response(null, { status: 204 });
  }
  const f = b2.files.get(key), range = r.headers.get("range")?.match(/(\d+)-(\d+)/);
  if (!f) return error("NoSuchKey", 404);
  if (method === "HEAD") return new Response(null, { headers: { "content-length": String(f.bytes.length) } });
  return range ? new Response(f.bytes.subarray(+range[1], +range[2] + 1), { status: 206 }) : new Response(f.bytes, { headers: { "content-type": f.type } });
}
