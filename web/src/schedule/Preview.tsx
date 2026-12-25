// How a post will look in the Instagram and YouTube apps, before it goes out.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ToggleButton } from "react-aria-components";
import {
  RiArrowLeftSLine, RiArrowRightSLine, RiBookmarkFill, RiBookmarkLine, RiChat3Line, RiHeart3Fill, RiHeart3Line, RiImageLine, RiLoopLeftLine, RiMessage2Line, RiMoreFill,
  RiMusic2Line, RiPlayFill, RiSendPlaneLine, RiShareForwardLine, RiThumbDownFill, RiThumbDownLine, RiThumbUpFill, RiThumbUpLine, RiVolumeMuteLine, RiVolumeUpLine, type RemixiconComponentType,
} from "@remixicon/react";
import { Preview as Chat } from "../components/Preview";
import { useStore } from "../store";
import type { Automation } from "../types";
import { coverOf, makeCover, viewable } from "./covers";
import { timeOf, typeName, type Channel, type Platform, type PostDraft, type PostFile } from "./types";
import { Avatar, Segmented, cx } from "../ui";

const focus = "cursor-pointer rounded-sm outline-none data-focus-visible:outline-2 data-focus-visible:outline-offset-2 data-focus-visible:outline-current";
const shadow = "drop-shadow-[0_1px_2px_rgb(0_0_0/0.5)]";
const plainFocus = "cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";
/** The apps' own colors, which stay the same whatever InstaDM looks like. */
const LIKED = "text-[#ff3040]";

/** YouTube decides by shape and length. Empty while the file isn't measured yet. */
const onYouTube = (f?: PostFile) => (!f?.seconds || !f.width || !f.height ? "" : f.width <= f.height && f.seconds <= 180 ? "Short" : "Video");

// ---------- small parts ----------
/** Hashtags and mentions (and links, on YouTube) stand out, as they do in the apps. */
function Rich({ text, className, links = false }: { text: string; className: string; links?: boolean }) {
  const parts = text.split(links ? /(#[\p{L}\p{M}\p{N}_]+|https?:\/\/\S+)/gu : /([#@][\p{L}\p{M}\p{N}_.]+)/gu);
  return <>{parts.map((p, i) => (i % 2 ? <span key={i} className={className}>{p}</span> : p))}</>;
}

/** Cut to a few lines with "more", like the apps do. */
function Cut({ text, children, lines, more }: { text: string; children: ReactNode; lines: "line-clamp-1" | "line-clamp-2"; more: string }) {
  const [open, setOpen] = useState(false);
  const long = text.includes("\n") || text.length > (lines === "line-clamp-1" ? 34 : 80);
  return (
    <div className={cx("wrap-anywhere whitespace-pre-wrap", open && "max-h-40 overflow-y-auto")}>
      <span className={open ? undefined : lines}>{children}</span>
      {long && <button type="button" aria-expanded={open} className={cx(plainFocus, "opacity-75")} onClick={() => setOpen(!open)}>{open ? "less" : more}</button>}
    </div>
  );
}

function Toggle({ label, on, onChange, icons: [Off, On], className, text, color }: { label: string; on: boolean; onChange: (on: boolean) => void; icons: [RemixiconComponentType, RemixiconComponentType]; className?: string; text?: string; color?: string }) {
  const Icon = on ? On : Off;
  return (
    <ToggleButton aria-label={label} isSelected={on} onChange={onChange} className={cx(focus, "flex items-center gap-1.5", className)}>
      <Icon aria-hidden className={cx("size-6 transition-transform duration-200 motion-safe:data-on:scale-110", on && color)} data-on={on || undefined} />
      {text && <span className="text-xs">{text}</span>}
    </ToggleButton>
  );
}
/** Something the app shows here that has nothing to try. */
const Still = ({ icon: Icon, text }: { icon: RemixiconComponentType; text?: string }) => <span aria-hidden className="flex flex-col items-center gap-0.5"><Icon className="size-6" />{text && <span className="text-xs">{text}</span>}</span>;

/** The photo or video itself. A video is only downloaded when it's played, and a double click likes it. */
function Media({ file, fill, onLike, lower = false }: { file?: PostFile; fill: boolean; onLike?: () => void; /** Keeps the sound button clear of a header. */ lower?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [, redraw] = useState(0);
  const cover = file && coverOf(file);
  // Another file starts with its cover again; a new one's cover may still be on its way.
  useEffect(() => { if (file && !cover) void makeCover(file).then(() => redraw((n) => n + 1), () => {}); }, [file?.url, cover]);
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(false);
  const fit = cx("absolute inset-0 size-full", fill ? "object-cover" : "object-contain");
  if (!file) return <span className="absolute inset-0 grid place-content-center justify-items-center gap-2 bg-neutral-900 text-sm text-neutral-300"><RiImageLine aria-hidden className="size-6" />Add a photo or video to see it here</span>;
  if (file.type === "image") return <img src={viewable(file.url)} alt="Your photo" referrerPolicy="no-referrer" className={fit} onDoubleClick={onLike} />;
  return (
    <>
      <video ref={video} key={file.url} src={viewable(file.url)} poster={cover} preload="none" playsInline muted={!sound} className={fit} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} />
      <button type="button" aria-label={playing ? "Pause the video" : "Play the video"} onDoubleClick={onLike} onClick={() => { const v = video.current; if (v?.paused) void v.play().catch(() => {}); else v?.pause(); }}
        className="absolute inset-0 grid cursor-pointer place-items-center outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
        {!playing && <span className="grid size-14 place-items-center rounded-full bg-black/45 text-white"><RiPlayFill aria-hidden className="size-7" /></span>}
      </button>
      <button type="button" aria-label={sound ? "Turn the sound off" : "Turn the sound on"} onClick={() => setSound(!sound)} className={cx(plainFocus, "absolute end-3 grid size-8 place-items-center rounded-full bg-black/45 text-white", lower ? "top-14" : "top-3")}>
        {sound ? <RiVolumeUpLine aria-hidden className="size-4" /> : <RiVolumeMuteLine aria-hidden className="size-4" />}
      </button>
    </>
  );
}

/** A full-screen vertical video, photo or story. As wide as the window's height allows. */
const Phone = ({ children }: { children: ReactNode }) => (
  <div className="relative mx-auto aspect-9/16 w-[min(100%,max(15rem,calc((100dvh-21rem)*0.5625)))] overflow-hidden rounded-xl bg-black text-sm text-white">{children}</div>
);
const Shade = () => <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-black/75 to-transparent" />;

// ---------- Instagram ----------
interface Who { name: string; picture?: string | null }

function Reel({ d, who }: { d: PostDraft; who: Who }) {
  const [liked, setLiked] = useState(false), [saved, setSaved] = useState(false);
  return (
    <Phone>
      <Media file={d.files[0]} fill={false} onLike={() => setLiked(true)} />
      <Shade />
      <div className={cx("absolute end-2.5 bottom-4 flex flex-col items-center gap-4.5", shadow)}>
        <Toggle label="Like" on={liked} onChange={setLiked} icons={[RiHeart3Line, RiHeart3Fill]} color={LIKED} />
        <Still icon={RiChat3Line} />
        <Still icon={RiSendPlaneLine} />
        <Toggle label="Save" on={saved} onChange={setSaved} icons={[RiBookmarkLine, RiBookmarkFill]} />
        <Still icon={RiMoreFill} />
      </div>
      <div className={cx("absolute start-3 end-14 bottom-4 flex flex-col gap-2", shadow)}>
        <span className="flex min-w-0 items-center gap-2">
          <Avatar src={who.picture} name={who.name} size="sm" />
          <span className="min-w-0"><span className="block truncate font-semibold">{who.name}</span>{d.aiContent && <span className="block text-xs">AI info</span>}</span>
          <span aria-hidden className="shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-white/70 ring-inset">Follow</span>
        </span>
        <Cut text={d.caption} lines="line-clamp-1" more="more">{d.caption ? <Rich text={d.caption} className="font-semibold" /> : <span className="text-white/75">Your caption shows here</span>}</Cut>
        <span className="flex items-center gap-1.5 text-xs"><RiMusic2Line aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{who.name} · Original audio</span></span>
      </div>
    </Phone>
  );
}

function FeedPost({ d, who }: { d: PostDraft; who: Who }) {
  const [liked, setLiked] = useState(false), [saved, setSaved] = useState(false), [at, setAt] = useState(0);
  const first = d.files[0], count = d.files.length, i = Math.min(at, Math.max(count - 1, 0));
  // Everything takes the first one's shape, between 4:5 and 1.91:1.
  const shape = first?.width && first.height ? Math.min(1.91, Math.max(0.8, first.width / first.height)) : 0.8;
  const arrow = cx(plainFocus, "absolute top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black");
  return (
    <div className="overflow-hidden rounded-xl border bg-surface text-sm text-fg">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Avatar src={who.picture} name={who.name} size="sm" />
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{who.name}</span>{d.aiContent && <span className="block text-xs text-fg-2">AI info</span>}</span>
        <RiMoreFill aria-hidden className="size-5" />
      </div>
      <div className="relative overflow-hidden bg-black" style={{ aspectRatio: shape }}>
        <Media key={d.files[i]?.url} file={d.files[i]} fill onLike={() => setLiked(true)} />
        {count > 1 && <span className="absolute end-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white tabular-nums">{i + 1}/{count}</span>}
        {i > 0 && <button type="button" aria-label="Previous one" className={cx(arrow, "start-2")} onClick={() => setAt(i - 1)}><RiArrowLeftSLine aria-hidden className="size-5" /></button>}
        {i < count - 1 && <button type="button" aria-label="Next one" className={cx(arrow, "end-2")} onClick={() => setAt(i + 1)}><RiArrowRightSLine aria-hidden className="size-5" /></button>}
      </div>
      {count > 1 && <div aria-hidden className="flex justify-center gap-1 pt-2.5">{d.files.map((f, n) => <span key={f.url + n} className={cx("size-1.5 rounded-full", n === i ? "bg-[#0095f6]" : "bg-line-strong")} />)}</div>}
      <div className="flex items-center gap-3.5 px-3 pt-2.5">
        <Toggle label="Like" on={liked} onChange={setLiked} icons={[RiHeart3Line, RiHeart3Fill]} color={LIKED} />
        <Still icon={RiChat3Line} />
        <Still icon={RiSendPlaneLine} />
        <Toggle label="Save" on={saved} onChange={setSaved} icons={[RiBookmarkLine, RiBookmarkFill]} className="ms-auto" />
      </div>
      <div className="px-3 pt-2 pb-3.5">
        <Cut text={`${who.name} ${d.caption}`} lines="line-clamp-2" more="more"><b className="font-semibold">{who.name}</b> {d.caption ? <Rich text={d.caption} className="text-accent-fg" /> : <span className="text-fg-2">Your caption shows here</span>}</Cut>
      </div>
    </div>
  );
}

function Story({ d, who }: { d: PostDraft; who: Who }) {
  const [liked, setLiked] = useState(false);
  return (
    <Phone>
      <Media file={d.files[0]} fill={false} lower />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-black/60 to-transparent" />
      <Shade />
      <div className={cx("pointer-events-none absolute inset-x-3 top-2.5 flex flex-col gap-2", shadow)}>
        <span aria-hidden className="h-0.5 overflow-hidden rounded-full bg-white/35"><span className="block h-full w-1/3 bg-white" /></span>
        <span className="flex items-center gap-2"><Avatar src={who.picture} name={who.name} size="sm" /><b className="truncate font-semibold">{who.name}</b><span className="shrink-0 text-white/75">now</span>{d.aiContent && <span className="shrink-0 text-xs">AI info</span>}<RiMoreFill aria-hidden className="ms-auto size-5 shrink-0" /></span>
      </div>
      <div className="absolute inset-x-3 bottom-3 flex items-center gap-3">
        <span aria-hidden className="flex-1 rounded-full px-4 py-2 ring-1 ring-white/50 ring-inset">Send message</span>
        <Toggle label="Like" on={liked} onChange={setLiked} icons={[RiHeart3Line, RiHeart3Fill]} color={LIKED} />
        <Still icon={RiSendPlaneLine} />
      </div>
    </Phone>
  );
}

// ---------- YouTube ----------
type Vote = "up" | "down" | null;

function Short({ d, who }: { d: PostDraft; who: Who }) {
  const [vote, setVote] = useState<Vote>(null);
  return (
    <Phone>
      <Media file={d.files[0]} fill={false} onLike={() => setVote("up")} />
      <Shade />
      <div className={cx("absolute end-2.5 bottom-4 flex flex-col items-center gap-3.5", shadow)}>
        <Toggle label="Like" text="Like" on={vote === "up"} onChange={(on) => setVote(on ? "up" : null)} icons={[RiThumbUpLine, RiThumbUpFill]} className="flex-col gap-0.5" />
        <Toggle label="Dislike" text="Dislike" on={vote === "down"} onChange={(on) => setVote(on ? "down" : null)} icons={[RiThumbDownLine, RiThumbDownFill]} className="flex-col gap-0.5" />
        {!d.madeForKids && <Still icon={RiMessage2Line} text="Comments" />}
        <Still icon={RiShareForwardLine} text="Share" />
        <Still icon={RiLoopLeftLine} text="Remix" />
      </div>
      <div className={cx("absolute start-3 end-20 bottom-4 flex flex-col gap-2", shadow)}>
        {d.aiContent && <span className="w-fit rounded-sm bg-black/50 px-1.5 py-0.5 text-xs">Altered or synthetic content</span>}
        <span className="flex min-w-0 items-center gap-2"><Avatar src={who.picture} name={who.name} size="sm" /><span className="truncate font-medium">{who.name}</span></span>
        <span aria-hidden className="w-fit rounded-full bg-white px-3 py-1 text-xs font-medium text-black">Subscribe</span>
        <p className="line-clamp-2 wrap-anywhere">{d.title || <span className="text-white/75">Your title shows here</span>}</p>
      </div>
    </Phone>
  );
}

function WatchPage({ d, who, description }: { d: PostDraft; who: Who; description: string }) {
  const [vote, setVote] = useState<Vote>(null);
  const pill = "flex items-center rounded-full bg-muted px-3 py-1.5";
  return (
    <div className="overflow-hidden rounded-xl border bg-surface text-sm text-fg">
      <div className="relative aspect-video bg-black"><Media file={d.files[0]} fill={false} /></div>
      <div className="flex flex-col gap-3 p-3.5">
        <p className="text-lg font-semibold wrap-anywhere">{d.title || <span className="font-normal text-fg-2">Your title shows here</span>}</p>
        <div className="flex items-center gap-2.5">
          <Avatar src={who.picture} name={who.name} size="sm" />
          <span className="min-w-0 flex-1 truncate font-medium">{who.name}</span>
          <span aria-hidden className="rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-on-ink">Subscribe</span>
        </div>
        <div className="flex flex-wrap gap-2 [&_svg]:size-4.5">
          <span className={cx(pill, "gap-3")}>
            <Toggle label="Like" text="Like" on={vote === "up"} onChange={(on) => setVote(on ? "up" : null)} icons={[RiThumbUpLine, RiThumbUpFill]} />
            <Toggle label="Dislike" on={vote === "down"} onChange={(on) => setVote(on ? "down" : null)} icons={[RiThumbDownLine, RiThumbDownFill]} />
          </span>
          <span aria-hidden className={cx(pill, "gap-1.5 text-xs")}><RiShareForwardLine />Share</span>
        </div>
        <Description text={description} ai={d.aiContent} />
      </div>
    </div>
  );
}
const Description = ({ text, ai }: { text: string; ai?: boolean }) => (
  <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-sm text-fg">
    <Cut key={String(!text)} text={text} lines="line-clamp-2" more="more">{text ? <Rich links text={text} className="text-accent-fg" /> : <span className="text-fg-2">Your description shows here</span>}</Cut>
    {ai && <p className="border-t pt-2 text-xs text-fg-2">Altered or synthetic content</p>}
  </div>
);

// ---------- everything together ----------
export function Preview({ d, to, description, channel, autoDm, zone, className }: { d: PostDraft; to: Record<Platform, boolean>; description: string; channel: Channel | null; autoDm?: Automation; zone: string; className?: string }) {
  const { data } = useStore();
  const [tab, setTab] = useState<Platform | "dm">("instagram");
  const tabs = [...(to.instagram ? [{ id: "instagram" as const, label: "Instagram" }] : []), ...(to.youtube ? [{ id: "youtube" as const, label: "YouTube" }] : []), ...(autoDm ? [{ id: "dm" as const, label: "Auto-DM" }] : [])];
  const shown = tabs.find((t) => t.id === tab)?.id ?? tabs[0]?.id, youtube = shown === "youtube", file = d.files[0];
  const insta: Who = { name: (data.account.ok && data.account.username) || "your_account", picture: data.account.profile_picture_url };
  const tube: Who = { name: channel?.title ?? "Your channel", picture: channel?.picture };
  const short = onYouTube(file) !== "Video";
  const rows: [string, string][] = [["When", d.at ? `${new Date(d.at).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}, ${timeOf(d.at)} (${zone})` : "Not chosen yet"]];
  if (to.instagram) rows.push(["Instagram", `${typeName({ ...d, platform: "instagram" })} on @${insta.name}`]);
  if (to.youtube) rows.push(["YouTube", `${onYouTube(file) || "Video"} on ${tube.name}`], ["Made for kids", d.madeForKids ? "Yes" : "No"]);
  if (to.instagram && d.kind === "post") rows.push(["Auto-DM", !autoDm ? "None" : autoDm.trigger.anyComment ? "On any comment" : `When they comment ${autoDm.trigger.keywords.map((k) => k.toUpperCase()).join(" or ") || "a word"}`]);
  if (d.aiContent) rows.push(["AI label", "Yes"]);
  return (
    <aside aria-label="Preview" className={cx("flex flex-col gap-4 max-lg:mx-auto max-lg:w-full max-lg:max-w-sm lg:sticky lg:top-6", className)}>
      {tabs.length > 1 && <Segmented label="Preview" className="w-full" value={shown!} onChange={setTab} options={tabs} />}
      {shown === "dm" ? <Chat d={autoDm!} word="" /> : youtube
        ? short ? <><Short d={d} who={tube} /><div className="flex flex-col gap-1.5"><h3 className="text-sm text-fg-2">Description, in the Short's menu</h3><Description text={description} /></div></> : <WatchPage d={d} who={tube} description={description} />
        : d.kind === "story" ? <Story d={d} who={insta} /> : d.files.length === 1 && file.type === "video" ? <Reel d={d} who={insta} /> : <FeedPost d={d} who={insta} />}
      <dl aria-label="What goes out" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-fg-2">{k}</dt><dd className="text-fg wrap-anywhere">{v}</dd></div>)}
      </dl>
    </aside>
  );
}
