import { useState } from "react";
import { RiAddLine, RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import { bundleName, bundleTime, lead, platformOf, PLATFORM, timeOf, type Bundle, type Post } from "./types";
import { Button, Card } from "../ui";

const DOT: Record<Post["status"], string> = { draft: "bg-fg-3", scheduled: "bg-accent", publishing: "bg-accent", published: "bg-good", failed: "bg-bad" };

/** A month of posts. Weeks start on Monday. */
export function Month({ posts, onOpen, onNew }: { posts: Bundle[]; onOpen: (b: Bundle) => void; onNew: (day: Date) => void }) {
  const [first, setFirst] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const step = (by: number) => setFirst(new Date(first.getFullYear(), first.getMonth() + by, 1));
  const blank = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((blank + days) / 7) * 7 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), i - blank + 1));
  const today = new Date(new Date().toDateString()).getTime();
  const title = first.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  return (
    <Card as="section" aria-label={title} className="overflow-hidden">
      <div className="flex items-center gap-1 px-5 py-3">
        <h2 className="me-auto font-display text-lg font-semibold text-fg" aria-live="polite">{title}</h2>
        <Button size="sm" variant="tertiary" onPress={() => setFirst(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</Button>
        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowLeftSLine} aria-label="Previous month" onPress={() => step(-1)} />
        <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowRightSLine} aria-label="Next month" onPress={() => step(1)} />
      </div>
      <div className="grid grid-cols-7 border-t">
        {cells.slice(0, 7).map((d) => <span key={d.getDay()} className="px-2 py-1.5 text-xs text-fg-2">{d.toLocaleDateString(undefined, { weekday: "short" })}</span>)}
      </div>
      <ol className="grid grid-cols-7">
        {cells.map((d) => {
          const inMonth = d.getMonth() === first.getMonth();
          const list = posts.filter((b) => bundleTime(b) && new Date(bundleTime(b)).toDateString() === d.toDateString()).sort((a, b) => bundleTime(a) - bundleTime(b));
          const name = d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
          return (
            <li key={d.toISOString()} aria-label={name} className={`group flex min-h-28 min-w-0 flex-col gap-1 border-t border-r p-1.5 nth-[7n]:border-r-0 ${inMonth ? "" : "bg-sunken"}`}>
              <span className="flex items-center justify-between">
                <span className={`grid size-6 place-items-center rounded-full text-sm ${d.getTime() === today ? "bg-accent text-white" : inMonth ? "text-fg" : "text-fg-2"}`}>{d.getDate()}</span>
                {d.getTime() >= today && <span className="opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"><Button size="xs" iconOnly variant="tertiary" leadingIcon={RiAddLine} aria-label={`Schedule a post on ${name}`} onPress={() => onNew(d)} /></span>}
              </span>
              {list.map((b) => {
                const p = lead(b), time = timeOf(new Date(bundleTime(b)).toISOString()), where = b.map((x) => PLATFORM[platformOf(x)]).join(" and ");
                return (
                <button key={p.id} type="button" onClick={() => onOpen(b)} title={`${bundleName(b)} (${where})`} aria-label={`${where} at ${time}, ${p.status}: ${bundleName(b).slice(0, 60)}`}
                  className="flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-sm bg-muted px-1.5 py-1 text-start text-xs text-fg hover:bg-hover focus-visible:outline-2 focus-visible:outline-accent">
                  <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[p.status]}`} />
                  <span className="truncate">{time} {bundleName(b)}</span>
                </button>
                );
              })}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
