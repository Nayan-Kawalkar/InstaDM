import { RiExternalLinkLine, RiInstagramLine, RiYoutubeLine } from "@remixicon/react";
import { PLATFORM, isWaiting, isYouTube, platformOf, type Post } from "./types";
import { Badge, cx, nativeRing, type Tone } from "../ui";

function stateOf(p: Post): [string, Tone] {
  if (p.status === "draft") return ["", "neutral"];
  if (p.status === "failed") return ["failed", "bad"];
  if (isWaiting(p)) return ["ready", "good"];
  if (p.status === "published") return ["posted", "good"];
  if (p.status === "publishing" || Date.parse(p.at!) <= Date.now()) return [isYouTube(p) ? "uploading" : "posting now", "accent"];
  return ["", "neutral"];
}

/** Where one half of a post goes and how that's going. Opens it once it's there. */
export function PlatformChip({ p }: { p: Post }) {
  const [state, tone] = stateOf(p);
  const Icon = isYouTube(p) ? RiYoutubeLine : RiInstagramLine;
  const name = PLATFORM[platformOf(p)];
  const chip = <Badge tone={tone}><Icon aria-hidden className="size-3.5" />{name}{state && ` ${state}`}{p.permalink && <RiExternalLinkLine aria-hidden className="size-3" />}</Badge>;
  return p.permalink ? <a href={p.permalink} target="_blank" rel="noopener" aria-label={`Open on ${name} (${state})`} className={cx("rounded-full hover:underline", nativeRing)}>{chip}</a> : chip;
}
