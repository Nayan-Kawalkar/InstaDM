import type { DragEvent } from "react";
import { RiAlertLine, RiCheckLine, RiFlashlightLine, RiInstagramLine, RiLoader4Line, RiYoutubeLine } from "@remixicon/react";
import { useStore } from "../store";
import { Cover } from "../components/common";
import { PostMenu, editable, type PostActions } from "./PostMenu";
import { Thumb } from "./Thumb";
import { PLATFORM, bundleFile, bundleName, bundleTime, isWaiting, isYouTube, platformOf, timeOf, typeName, type Bundle } from "./types";
import { cx, nativeRing } from "../ui";

/** Planned or drafted, with nothing sent yet, so its time can change freely. */
export const canMove = (b: Bundle) => editable(b).length === b.length && b.every((p) => p.status !== "failed");

function stateOf(b: Bundle) {
  if (b.some((p) => p.status === "failed")) return { text: `${b.filter((p) => p.status === "failed").map((p) => PLATFORM[platformOf(p)]).join(" and ")} failed`, icon: RiAlertLine, look: "text-bad" };
  if (b.every((p) => p.status === "published")) return b.some(isWaiting) ? { text: "Ready", icon: RiCheckLine, look: "text-good" } : { text: "Posted", icon: RiCheckLine, look: "text-good" };
  if (b.every((p) => p.status === "draft")) return { text: "Draft", icon: null, look: "text-fg-2" };
  if (editable(b).length < b.length) return { text: "Posting now", icon: RiLoader4Line, look: "text-accent-fg" };
  return null;
}

interface Props extends PostActions { b: Bundle; dragging: boolean; onDrag: (b: Bundle | null) => void }

/** A post as its cover, for the week board. Drag it to another time, or open it to edit. */
export function PostCard({ b, dragging, onDrag, ...actions }: Props) {
  const { data, media } = useStore();
  const ig = b.find((p) => !isYouTube(p));
  const auto = ig?.automationId ? data.automations.find((a) => a.id === ig.automationId) : undefined;
  const finished = b.every((p) => p.status === "published");
  const cover = finished && ig ? media.items.find((m) => m.id === ig.mediaId) : undefined;
  const name = bundleName(b), time = bundleTime(b), state = stateOf(b), movable = canMove(b);
  const where = b.map((p) => PLATFORM[platformOf(p)]).join(" and ");
  const type = ig ? typeName(ig) : "";
  const video = (e: { currentTarget: HTMLElement }) => e.currentTarget.querySelector("video");
  return (
    <article draggable={movable} onDragEnd={() => onDrag(null)}
      onDragStart={(e: DragEvent) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", name); onDrag(b); }}
      className={cx("group relative flex min-w-0 flex-col gap-2 transition-opacity", movable && "lg:cursor-grab", dragging && "opacity-40")}>
      <button type="button" onClick={() => actions.onOpen(b)} aria-label={`${where}${time ? ` at ${timeOf(new Date(time).toISOString())}` : ""}: ${name.slice(0, 80)}`}
        onMouseEnter={(e) => { if (!matchMedia("(prefers-reduced-motion: reduce)").matches) void video(e)?.play().catch(() => {}); }}
        onMouseLeave={(e) => { const v = video(e); if (v) { v.pause(); v.currentTime = 0.1; } }}
        className={cx("relative block w-full cursor-[inherit] overflow-hidden rounded-lg max-lg:cursor-pointer", nativeRing)}>
        {cover ? <Cover media={cover} className="aspect-[4/5] w-full lg:aspect-[9/16]" /> : <Thumb file={bundleFile(b) ?? (finished ? { url: "", type: "video" } : undefined)} className="aspect-[4/5] w-full lg:aspect-[9/16]" />}
        <span aria-hidden className="absolute start-2 bottom-2 flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-1 text-white">
          {b.map((p) => (isYouTube(p) ? <RiYoutubeLine key={p.id} className="size-4" /> : <RiInstagramLine key={p.id} className="size-4" />))}
        </span>
      </button>
      <PostMenu b={b} {...actions} className="absolute! end-1.5 top-1.5 bg-black/65! text-white! lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100 lg:data-pressed:opacity-100" />
      <div className="min-w-0">
        <p className="truncate text-sm/5 font-medium text-fg" title={name}>{name}</p>
        <p className="mt-0.5 flex h-4 min-w-0 items-center gap-1 text-xs text-fg-2">
          {state ? <span className={cx("inline-flex items-center gap-1", state.look)}>{state.icon && <state.icon aria-hidden className="size-3.5 shrink-0" />}{state.text}</span> : (
            <>{type && type !== "Post" && type !== name && <span>{type}</span>}{auto && <span className="inline-flex min-w-0 items-center gap-0.5" title={`Auto-DM: ${auto.name}`}><RiFlashlightLine aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{auto.name}</span></span>}</>
          )}
        </p>
      </div>
    </article>
  );
}
