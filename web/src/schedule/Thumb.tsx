import { RiImageLine, RiVideoLine } from "@remixicon/react";
import type { PostFile } from "./types";

/** A photo, or a video's first frame. */
export function Thumb({ file, className, controls = false }: { file?: PostFile; className: string; controls?: boolean }) {
  const Icon = file?.type === "video" ? RiVideoLine : RiImageLine;
  return (
    <span className={`relative grid shrink-0 place-items-center overflow-hidden bg-muted text-icon-tertiary ${className}`}>
      <Icon aria-hidden className="size-5" />
      {file?.type === "image" && <img key={file.url} src={file.url} alt="" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />}
      {file?.type === "video" && file.url && <video key={file.url} src={`${file.url}#t=0.1`} preload="metadata" muted playsInline controls={controls} className="absolute inset-0 size-full object-cover" />}
    </span>
  );
}
