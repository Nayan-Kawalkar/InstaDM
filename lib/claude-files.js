// Lets Claude send files from its own computer straight to our file storage:
// photos and videos to post, and files (a PDF, for example) to give out in an auto-DM.
// upload_file only hands out a one-hour permission for one new file.
import crypto from "node:crypto";
import { del, list } from "@vercel/blob";
import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import * as store from "./store.js";
import { READ, S, ToolError, WRITE, account, schema } from "./claude-common.js";
import { uploadFolder, uploadsReady } from "./posts.js";

const MB = 1024 * 1024;
const POST_TYPES = { mp4: "video/mp4", mov: "video/quicktime", jpg: "image/jpeg", jpeg: "image/jpeg" };
// No web pages or scripts: these links are opened by strangers.
const RESOURCE_TYPES = {
  pdf: "application/pdf", zip: "application/zip", txt: "text/plain", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", mp4: "video/mp4",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
// Outside posts/, so the daily clean-up of unused post files never touches these.
const resourceFolder = (acctId) => `resources/${acctId}/`;
const needStorage = () => {
  if (!uploadsReady()) throw new ToolError("File storage isn't connected yet. The owner connects it in Vercel: Storage → Create → Blob, Public access, then redeploys.");
};
async function resources(acctId) {
  const files = [];
  let cursor;
  do {
    const page = await list({ prefix: resourceFolder(acctId), limit: 1000, cursor });
    files.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : null;
  } while (cursor);
  return files;
}
const nameOf = (pathname) => pathname.split("/").at(-1);

export const FILE_TOOLS = [
  {
    name: "upload_file",
    description:
      'Upload a file from this computer. Returns a curl command to run; its answer has the file\'s "url". For use "post", pass that url in schedule_post\'s files within 24 hours, or it\'s deleted. For use "resource", pass it in save_auto_dm\'s links: anyone with the link can open it, so check with the user that the file is meant to be given out.',
    inputSchema: schema(
      {
        account,
        use: { type: "string", enum: ["post", "resource"], description: "post: a photo or video to publish. resource: a file to send people in an auto-DM" },
        filename: { ...S, description: "The file's name with its ending. post: .mp4, .mov or .jpg (convert others first), up to 500 MB, or 300 MB for Instagram. resource: .pdf, .zip, .docx, .xlsx, .pptx, .csv, .txt, .png, .jpg or .mp4, up to 100 MB. People see a resource's name" },
      },
      ["account", "use", "filename"]
    ),
    annotations: { ...WRITE, destructiveHint: false },
    run: async ({ use, filename }, acct) => {
      needStorage();
      const types = use === "post" ? POST_TYPES : RESOURCE_TYPES;
      const [, base, ending] = filename.split(/[\\/]/).at(-1).match(/^(.*)\.([a-z0-9]+)$/i) ?? [];
      const ext = ending?.toLowerCase();
      if (!Object.hasOwn(types, ext ?? "")) throw new ToolError(`Use a file ending in ${Object.keys(types).map((t) => "." + t).join(", ")}`);
      const clean = base.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "file";
      const pathname = `${use === "post" ? uploadFolder(acct.id) : resourceFolder(acct.id)}${crypto.randomBytes(9).toString("hex")}/${clean}.${ext}`;
      const token = await generateClientTokenFromReadWriteToken({
        pathname,
        allowedContentTypes: [types[ext]],
        maximumSizeInBytes: (use === "post" ? 500 : 100) * MB,
        validUntil: Date.now() + 60 * 60_000,
        addRandomSuffix: false,
        allowOverwrite: false,
      });
      const headers = { authorization: `Bearer ${token}`, "x-api-version": "13", "x-vercel-blob-access": "public", "x-content-type": types[ext], "x-add-random-suffix": "0" };
      return {
        run: `curl -sS -T "PATH_TO_FILE" ${Object.entries(headers).map(([k, v]) => `-H "${k}: ${v}"`).join(" ")} "https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}"`,
        note: 'Replace PATH_TO_FILE and run it (curl.exe in PowerShell) within the hour. Use the "url" in the answer. An "error" means nothing was uploaded.',
      };
    },
  },
  {
    name: "list_resources",
    description: "List the files uploaded for a brand's auto-DMs, and which auto-DMs send each one.",
    inputSchema: schema({ account }, ["account"]),
    annotations: READ,
    run: async (_, acct) => {
      needStorage();
      const [files, autos] = await Promise.all([resources(acct.id), store.getAutomations(acct.id)]);
      return files.map((f) => ({ name: nameOf(f.pathname), url: f.url, size_kb: Math.ceil(f.size / 1024), sent_by: autos.filter((a) => a.delivery.resources.some((r) => r.url === f.url)).map((a) => a.name) }));
    },
  },
  {
    name: "delete_resource",
    description: "Permanently delete an uploaded resource file. The link stops working for everyone who already got it, so confirm with the user first. Refused while an auto-DM still sends it.",
    inputSchema: schema({ account, url: { ...S, description: "From list_resources" } }, ["account", "url"]),
    annotations: WRITE,
    run: async ({ url }, acct) => {
      needStorage();
      const file = (await resources(acct.id)).find((f) => f.url === url);
      if (!file) throw new ToolError("No such file on this brand. Use list_resources.");
      const user = (await store.getAutomations(acct.id)).find((a) => a.delivery.resources.some((r) => r.url === url) || a.delivery.message.includes(url));
      if (user) throw new ToolError(`The auto-DM "${user.name}" still sends this file. Change its links first.`);
      await del(url);
      await store.logActivity(acct.id, { type: "claude_file_delete", automation: nameOf(file.pathname), ok: true });
      return { deleted: nameOf(file.pathname) };
    },
  },
];
