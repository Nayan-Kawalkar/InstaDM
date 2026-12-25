import { useEffect, useRef, useState } from "react";
import { RiImageLine, RiVideoLine } from "@remixicon/react";
import type { PostFile } from "./types";

/** Our stored files are private: the site opens them for signed-in people. */
export const viewable = (url: string) => url.replace(/^https:\/\/s3\.[a-z0-9-]+\.backblazeb2\.com\/[^/]+\/(posts\/.+)$/, (_, key: string) => `/api/media?file=${encodeURIComponent(decodeURIComponent(key))}`);

/** A photo, or a video's first frame. Nothing is downloaded until it comes into view. */
export function Thumb({ file, className }: { file?: PostFile; className: string }) {
  const Icon = file?.type === "video" ? RiVideoLine : RiImageLine;
  const box = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen) return;
    const watch = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) setSeen(true); }, { rootMargin: "150px" });
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <span ref={box} className={`relative grid shrink-0 place-items-center overflow-hidden bg-muted text-fg-3 ${className}`}>
      <Icon aria-hidden className="size-5" />
      {seen && file?.type === "image" && <img key={file.url} src={viewable(file.url)} alt="" decoding="async" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
      {seen && file?.type === "video" && file.url && <video key={file.url} src={`${viewable(file.url)}#t=0.1`} preload="metadata" muted playsInline className="absolute inset-0 size-full object-cover" />}
    </span>
  );
}
