export interface Resource { title: string; url: string }

export interface Automation {
  id: string | null;
  name: string;
  enabled: boolean;
  scope: "media" | "all";
  mediaIds: string[];
  excludeMediaIds: string[];
  trigger: { anyComment: boolean; keywords: string[]; matchMode: "contains" | "word"; dmKeywords: boolean };
  publicReplies: string[];
  opener: { enabled: boolean; text: string; button: string };
  requireFollow: boolean;
  followPrompt: { text: string; button: string };
  delivery: { message: string; resources: Resource[]; style: "buttons" | "text" };
  createdAt?: string | null;
  updatedAt?: string | null;
}

export const FIELDS = ["comments", "openers", "followPrompts", "delivered"] as const;
export type Field = (typeof FIELDS)[number];
export type Counts = Partial<Record<Field, number>>;

export interface ActivityEvent {
  t: string;
  type: string;
  ok?: boolean;
  error?: string;
  user?: string;
  text?: string;
  automation?: string;
  automationId?: string;
}

/** A brand: one Instagram account and one YouTube channel that post together. */
export interface Account { id: string; brand?: string | null; color?: number; /** Whether its Instagram account is known. */ instagram?: boolean; youtube?: string | null; username?: string | null; name?: string | null; picture?: string | null; hasToken?: boolean; fromEnv?: boolean; addedAt?: string | null }
export interface ClaudeKey { active: boolean; createdAt?: string; lastUsed?: string | null }
export interface ManagedAccount extends Omit<Account, "youtube"> { hasLogin: boolean; claude: ClaudeKey | null; scheduled: number; nextPost: string | null; youtube: { id: string; title: string; picture: string | null } | null; active: number; total: number; paused: boolean; month: { comments: number; delivered: number } }

export interface Settings { paused: boolean; sendResourceIfFollowCheckFails: boolean; postingTimes: string[] }

export interface Profile { ok: boolean; error?: string; username?: string; followers_count?: number; media_count?: number; profile_picture_url?: string }

export interface Data {
  /** False for someone using one account's own login. */
  owner: boolean;
  accountId: string | null;
  automations: Automation[];
  settings: Settings;
  stats: Record<string, Counts>;
  activity: ActivityEvent[];
  status: { storage: boolean; token: boolean; tokenType: "facebook" | "instagram"; appSecret: boolean; verifyToken: boolean };
  account: Profile;
  daily: Record<string, Record<string, Counts>>;
  today: string;
  accounts: Account[];
}

export interface Media { id: string; type: string; caption?: string; thumb?: string | null; permalink: string; timestamp: string; comments: number; likes: number; views: number | null; reach: number | null; saves: number | null; shares: number | null }

export interface Video { id: string; title: string; thumb: string | null; permalink: string; timestamp: string; seconds: number; state: "public" | "unlisted" | "private" | "scheduled" | "refused"; views: number | null; likes: number | null; comments: number | null }
export interface ChannelVideos { channel: { id: string; title: string; picture: string | null; subscribers: number | null; views: number | null; videos: number | null } | null; items: Video[]; after: string | null }

export interface AccountsData {
  accounts: ManagedAccount[];
  unknown: { id: string; lastSeen: string }[];
  youtubeReady: boolean;
  instagramReady: boolean;
  /** The key that opens every brand. */
  claude: ClaudeKey | null;
  /** Claude apps that logged in without a key. */
  claudeApps: { id: string; app: "claude" | "code"; /** Null is every brand. */ brands: string[] | null; createdAt: string; lastUsed: string | null }[];
}
