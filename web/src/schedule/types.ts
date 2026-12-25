export interface PostFile {
  url: string; type: "image" | "video";
  /** Bytes, seconds and pixels, when known. */
  size?: number; seconds?: number; width?: number; height?: number;
  /** A small picture of it is stored too. */
  cover?: boolean;
}
export type PostStatus = "draft" | "scheduled" | "publishing" | "published" | "failed";

export type Platform = "instagram" | "youtube";

export interface Channel { id: string; title: string; picture: string | null }

export interface Post {
  id: string;
  platform?: Platform;
  /** Shared by the Instagram and YouTube halves of one post. */
  group?: string | null;
  title?: string;
  madeForKids?: boolean;
  aiContent?: boolean;
  kind: "post" | "story";
  files: PostFile[];
  /** Posted over a day ago, so its files were deleted. */
  filesGone?: boolean;
  caption: string;
  at: string | null;
  shareToFeed: boolean;
  automationId: string | null;
  status: PostStatus;
  error?: string | null;
  publishedAt?: string;
  mediaId?: string | null;
  permalink?: string;
}

export interface ScheduleData { accountId: string; posts: Post[]; uploads: boolean; youtube: { ready: boolean; channel: Channel | null }; lastTick: string | null }

/** What the form edits: one post, for one or both platforms. */
export type PostDraft = Pick<Post, "group" | "title" | "madeForKids" | "aiContent" | "kind" | "files" | "caption" | "at" | "shareToFeed" | "automationId"> & {
  /** YouTube's own description. Without it, YouTube gets the caption. */
  description?: string;
  /** The saved post for each platform. Empty for a new one. */
  ids: Partial<Record<Platform, string>>;
  /** Platforms it already went to, which can't be changed anymore. */
  done: Platform[];
};
export const platformOf = (p: Pick<Post, "platform">): Platform => p.platform ?? "instagram";
export const PLATFORM = { instagram: "Instagram", youtube: "YouTube" } as const;
export const isYouTube = (p: Pick<Post, "platform">) => p.platform === "youtube";
/** On YouTube already, but not public until its time. */
export const isWaiting = (p: Post) => p.status === "published" && Date.parse(p.publishedAt ?? "") > Date.now();

export const typeName = (p: Pick<Post, "platform" | "kind" | "files">) =>
  isYouTube(p) ? "YouTube" : p.kind === "story" ? "Story" : p.files.length > 1 ? "Carousel" : p.files[0]?.type === "video" ? "Reel" : p.files.length ? "Photo" : "Post";
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });
export const sortTime = (p: Post) => Date.parse(p.publishedAt ?? p.at ?? "") || 0;

// ---------- one post on both platforms ----------
/** The Instagram and YouTube halves of a post, Instagram first. Most have one half. */
export type Bundle = Post[];

export function bundles(posts: Post[]): Bundle[] {
  const map = new Map<string, Bundle>();
  for (const p of posts) map.set(p.group || p.id, [...(map.get(p.group || p.id) ?? []), p]);
  return [...map.values()].map((b) => b.sort((x, y) => Number(isYouTube(x)) - Number(isYouTube(y))));
}
export const isOpen = (p: Post) => ["draft", "scheduled", "failed"].includes(p.status);
/** The half that still has something to do, or the first one. */
export const lead = (b: Bundle) => b.find((p) => p.status === "failed") ?? b.find((p) => p.status !== "published") ?? b[0];
export const bundleTime = (b: Bundle) => sortTime(lead(b));
export const bundleName = (b: Bundle) => b.find((p) => p.title)?.title || b.find((p) => p.caption)?.caption || typeName(b[0]);
export const bundleFile = (b: Bundle) => b.flatMap((p) => (p.filesGone ? [] : p.files))[0];

/** A post as a new, unsaved one, to post it again. */
export function toCopy(b: Bundle, files: PostFile[], at: string | null): PostDraft {
  return { ...toDraft(b.map((p) => ({ ...p, status: "draft", files }))), group: null, ids: {}, done: [], at };
}
export function toDraft(b: Bundle): PostDraft {
  const open = b.filter(isOpen);
  const ig = open.find((p) => !isYouTube(p)), yt = open.find(isYouTube), any = ig ?? yt ?? b[0];
  return {
    group: any.group, ids: { ...(ig && { instagram: ig.id }), ...(yt && { youtube: yt.id }) }, done: b.filter((p) => !isOpen(p)).map(platformOf),
    title: yt?.title, madeForKids: yt?.madeForKids, aiContent: open.some((p) => p.aiContent),
    ...(ig && yt && ig.caption !== yt.caption ? { description: yt.caption } : {}),
    kind: any.kind, files: any.files, caption: any.caption, at: any.at, shareToFeed: ig?.shareToFeed ?? true, automationId: ig?.automationId ?? null,
  };
}
