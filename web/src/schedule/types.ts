export interface PostFile { url: string; type: "image" | "video" }
export type PostStatus = "draft" | "scheduled" | "publishing" | "published" | "failed";

export interface Post {
  id: string;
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

export interface ScheduleData { accountId: string; posts: Post[]; uploads: boolean; lastTick: string | null }

/** What the form edits. A new post has no id yet. */
export type PostDraft = Pick<Post, "kind" | "files" | "caption" | "at" | "shareToFeed" | "automationId"> & { id?: string };

export const typeName = (p: Pick<Post, "kind" | "files">) =>
  p.kind === "story" ? "Story" : p.files.length > 1 ? "Carousel" : p.files[0]?.type === "video" ? "Reel" : p.files.length ? "Photo" : "Post";
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const sortTime = (p: Post) => Date.parse(p.publishedAt ?? p.at ?? "") || 0;
