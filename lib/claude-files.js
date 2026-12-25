// Lets Claude send files from its own computer straight to our file storage:
// photos and videos to post, and files (a PDF, for example) to give out in an auto-DM.
// upload_file only hands out a one-hour permission for one new file.
import * as store from "./store.js";
import { READ, S, ToolError, WRITE, account, schema } from "./claude-common.js";
import { allowUpload, listFiles, newKey, removeFiles, resourceFolder, SETUP, uploadFolder, uploadsReady } from "./files.js";

const MB = 1024 * 1024;
const POST_TYPES = { mp4: "video/mp4", mov: "video/quicktime", jpg: "image/jpeg", jpeg: "image/jpeg" };
// No web pages or scripts: these links are opened by strangers.
const RESOURCE_TYPES = {
  pdf: "application/pdf", zip: "application/zip", txt: "text/plain", csv: "text/csv", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", mp4: "video/mp4",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const needStorage = () => {
  if (!uploadsReady()) throw new ToolError("File storage isn't connected yet. " + SETUP);
};
// People open a resource through our own site, which sends them on to the file.
const linkOf = (key, site) => `${site}/files/${key.replace(/^resources\//, "")}`;
const resources = async (acctId, site) => (await listFiles(resourceFolder(acctId))).map((f) => ({ ...f, link: linkOf(f.key, site) }));
const nameOf = (key) => key.split("/").at(-1);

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
        size_bytes: { type: "integer", description: "The file's exact size in bytes. Look it up on this computer first" },
      },
      ["account", "use", "filename", "size_bytes"]
    ),
    annotations: { ...WRITE, destructiveHint: false },
    run: async ({ use, filename, size_bytes }, acct, _, site) => {
      needStorage();
      const types = use === "post" ? POST_TYPES : RESOURCE_TYPES;
      const [, base, ending] = filename.split(/[\\/]/).at(-1).match(/^(.*)\.([a-z0-9]+)$/i) ?? [];
      const ext = ending?.toLowerCase();
      if (!Object.hasOwn(types, ext ?? "")) throw new ToolError(`Use a file ending in ${Object.keys(types).map((t) => "." + t).join(", ")}`);
      const clean = base.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "file";
      const max = use === "post" ? 500 : 100;
      if (!Number.isInteger(size_bytes) || size_bytes < 1) throw new ToolError('Give the file\'s exact size in "size_bytes"');
      if (size_bytes > max * MB) throw new ToolError(`The file can be up to ${max} MB`);
      const key = newKey(use === "post" ? uploadFolder(acct.id) : resourceFolder(acct.id), `${clean}.${ext}`);
      const { put, url } = await allowUpload(key, types[ext], size_bytes);
      return {
        run: `curl -sS --fail-with-body -T "PATH_TO_FILE" -H "Content-Type: ${types[ext]}" "${put}"`,
        url: use === "post" ? url : linkOf(key, site),
        note: "Replace PATH_TO_FILE and run it (curl.exe in PowerShell) within the hour. No output means it worked, and url is ready to use. Any output means nothing was uploaded.",
      };
    },
  },
  {
    name: "list_resources",
    description: "List the files uploaded for a brand's auto-DMs, and which auto-DMs send each one.",
    inputSchema: schema({ account }, ["account"]),
    annotations: READ,
    run: async (_, acct, _all, site) => {
      needStorage();
      const [files, autos] = await Promise.all([resources(acct.id, site), store.getAutomations(acct.id)]);
      return files.map((f) => ({ name: nameOf(f.key), url: f.link, size_kb: Math.ceil(f.size / 1024), sent_by: autos.filter((a) => a.delivery.resources.some((r) => r.url === f.link)).map((a) => a.name) }));
    },
  },
  {
    name: "delete_resource",
    description: "Permanently delete an uploaded resource file. The link stops working for everyone who already got it, so confirm with the user first. Refused while an auto-DM still sends it.",
    inputSchema: schema({ account, url: { ...S, description: "From list_resources" } }, ["account", "url"]),
    annotations: WRITE,
    run: async ({ url }, acct, _, site) => {
      needStorage();
      const file = (await resources(acct.id, site)).find((f) => f.link === url);
      if (!file) throw new ToolError("No such file on this brand. Use list_resources.");
      const user = (await store.getAutomations(acct.id)).find((a) => a.delivery.resources.some((r) => r.url === url) || a.delivery.message.includes(url));
      if (user) throw new ToolError(`The auto-DM "${user.name}" still sends this file. Change its links first.`);
      await removeFiles([file.url]);
      await store.logActivity(acct.id, { type: "claude_file_delete", automation: nameOf(file.key), ok: true });
      return { deleted: nameOf(file.key) };
    },
  },
];
