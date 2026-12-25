export interface PostFile { url: string; type: "image" | "video" }
export type PostStatus = "draft" | "scheduled" | "publishing" | "published" | "failed";

export interface Channel { id: string; title: string; picture: string | null }

export interface Post {
  id: string;
  platform?: "instagram" | "youtube";
  title?: string;
  madeForKids?: boolean;
  aiContent?: boolean;
  kind: "post" | "story";
  files: PostFile[];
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

/** What the form edits. A new post has no id yet. */
export type PostDraft = Pick<Post, "platform" | "title" | "madeForKids" | "aiContent" | "kind" | "files" | "caption" | "at" | "shareToFeed" | "automationId"> & { id?: string };
export const isYouTube = (p: Pick<Post, "platform">) => p.platform === "youtube";
/** On YouTube already, but not public until its time. */
export const isWaiting = (p: Post) => p.status === "published" && Date.parse(p.publishedAt ?? "") > Date.now();

export const typeName = (p: Pick<Post, "platform" | "kind" | "files">) =>
  isYouTube(p) ? "YouTube" : p.kind === "story" ? "Story" : p.files.length > 1 ? "Carousel" : p.files[0]?.type === "video" ? "Reel" : p.files.length ? "Photo" : "Post";
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const sortTime = (p: Post) => Date.parse(p.publishedAt ?? p.at ?? "") || 0;
