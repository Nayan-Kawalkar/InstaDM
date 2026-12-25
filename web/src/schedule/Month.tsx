import { useState } from "react";
import { Button, Card } from "@windesign-ds/react";
import { RiAddLine, RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { sortTime, timeOf, typeName, type Post } from "./types";

const DOT: Record<Post["status"], string> = { draft: "bg-muted", scheduled: "bg-accent-600", publishing: "bg-accent-600", published: "bg-status-success-text", failed: "bg-status-danger-text" };

/** A month of posts. Weeks start on Monday. */
export function Month({ posts, onOpen, onNew }: { posts: Post[]; onOpen: (p: Post) => void; onNew: (day: Date) => void }) {
  const [first, setFirst] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const step = (by: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + by, 1));
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - lead + 1));
  const today = new Date(new Date().toDateString()).getTime();
  const title = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return (
    <Card as="section" aria-label={title}>
      <div className="flex items-center gap-1 px-5 py-3">
        <h2 className="me-auto text-title-md-strong text-fg" aria-live="polite">{title}</h2>
        <Button size="sm" variant="tertiary" onPress={() => setFirst(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</Button>
        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowLeftSLine} aria-label="Previous month" onPress={() => step(-1)} />
        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowRightSLine} aria-label="Next month" onPress={() => step(1)} />
      </div>
      <div className="grid grid-cols-7 border-t border-line">
        {cells.slice(0, 7).map((d) => <span key={d.getDay()} className="px-2 py-1.5 text-caption text-fg-secondary">{d.toLocaleDateString(undefined, { weekday: "short" })}</span>)}
      </div>
      <ol className="grid grid-cols-7">
        {cells.map((d) => {
          const inMonth = d.getMonth() === first.getMonth();
          const list = posts.filter((p) => sortTime(p) && new Date(sortTime(p)).toDateString() === d.toDateString()).sort((a, b) => sortTime(a) - sortTime(b));
          const name = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
          return (
            <li key={d.toISOString()} aria-label={name} className={`group flex min-h-28 min-w-0 flex-col gap-1 border-t border-r border-line p-1.5 nth-[7n]:border-r-0 ${inMonth ? "" : "bg-sunken"}`}>
              <span className="flex items-center justify-between">
                <span className={`grid size-6 place-items-center rounded-full text-body-sm ${d.getTime() === today ? "bg-accent-600 text-on-action" : inMonth ? "text-fg" : "text-fg-secondary"}`}>{d.getDate()}</span>
                {d.getTime() >= today && <span className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"><Button size="xs" iconOnly variant="tertiary" leadingIcon={RiAddLine} aria-label={`Schedule a post on ${name}`} onPress={() => onNew(d)} /></span>}
              </span>
              {list.map((p) => (
                <button key={p.id} type="button" onClick={() => onOpen(p)} title={p.title || p.caption || typeName(p)} aria-label={`${typeName(p)} at ${timeOf(new Date(sortTime(p)).toISOString())}, ${p.status}: ${(p.title || p.caption).slice(0, 60)}`}
                  className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-control-sm bg-surface px-1 py-0.5 text-start text-caption text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus">
                  <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[p.status]}`} />
                  <span className="truncate">{timeOf(new Date(sortTime(p)).toISOString())} {p.title || p.caption || typeName(p)}</span>
                </button>
              ))}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
