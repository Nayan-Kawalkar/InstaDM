import { useEffect, useRef, useState } from "react";
import { RiImageLine, RiVideoLine } from "@remixicon/react";
import { coverOf, makeCover } from "./covers";
import type { PostFile } from "./types";

/** A small picture of a photo or video, once it comes into view. Never the video itself. */
export function Thumb({ file, className }: { file?: PostFile; className: string }) {
  const Icon = file?.type === "video" ? RiVideoLine : RiImageLine;
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [, redraw] = useState(0);
  useEffect(() => {
    if (seen) return;
    const watch = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) setSeen(true); }, { rootMargin: "150px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [seen]);
  const cover = file?.url ? coverOf(file) : undefined;
  useEffect(() => {
    if (!seen || !file?.url || cover) return;
    let live = true;
    makeCover(file).then(() => { if (live) redraw((n) => n + 1); }, () => {});
    return () => { live = false; };
  }, [seen, file?.url, cover]);
  return (
    <span ref={box} className={`relative grid shrink-0 place-items-center overflow-hidden bg-muted text-fg-3 ${className}`}>
      <Icon aria-hidden className="size-5" />
      {seen && cover && <img key={cover} src={cover} alt="" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}
