import { useState, type DragEvent, type ReactNode } from "react";
import { RiAddLine, RiArrowLeftSLine, RiArrowRightSLine, RiTimeLine } from "@remixicon/react";
import { PostCard, canMove } from "./PostCard";
import type { PostActions } from "./PostMenu";
import { fills, slotOn, startOfDay } from "./slots";
import { bundleTime, timeOf, type Bundle } from "./types";
import { Button, cx, nativeRing } from "../ui";

interface Props extends PostActions { posts: Bundle[]; times: string[]; onNew: (at: Date) => void; onMove: (b: Bundle, at: Date) => void; onTimes: () => void }

const clock = (d: Date) => timeOf(d.toISOString());
const short = (d: Date, month = true) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", ...(month && { month: "short" }) });

/** Seven days side by side: what goes out at each posting time, and what's still free. */
export function Week({ posts, times, onNew, onMove, onTimes, ...actions }: Props) {
  const [offset, setOffset] = useState(0);
  const [dragged, setDragged] = useState<Bundle | null>(null);
  const [over, setOver] = useState("");
  const today = startOfDay(new Date());
  const days = Array.from({ length: 7 }, (_, i) => startOfDay(today, offset + i));
  const planned = posts.filter((b) => bundleTime(b) && !b.every((p) => p.status === "draft"));
  const drafts = posts.filter((b) => b.every((p) => p.status === "draft"));
  const onDay = (d: Date) => planned.filter((b) => startOfDay(new Date(bundleTime(b))).getTime() === d.getTime());
  const free = days.flatMap((d) => times.map((t) => slotOn(d, t)).filter((s) => s.getTime() > Date.now() && !onDay(d).some((b) => fills(b, s)))).length;
  const count = days.reduce((n, d) => n + onDay(d).length, 0);
  const title = offset === 0 ? "Next 7 days" : `${short(days[0])} to ${short(days[6])}`;

  const drop = (key: string, at: Date) => ({
    onDragOver: (e: DragEvent) => { if (dragged && at.getTime() > Date.now()) { e.preventDefault(); e.stopPropagation(); setOver(key); } },
    onDragLeave: () => setOver((x) => (x === key ? "" : x)),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOver("");
      setDragged(null);
      if (dragged && canMove(dragged) && bundleTime(dragged) !== at.getTime()) onMove(dragged, at);
    },
  });
  const card = (b: Bundle) => <PostCard b={b} dragging={dragged?.[0].id === b[0].id} onDrag={setDragged} {...actions} />;

  return (
    <div className="flex flex-col gap-8">
      <section aria-label={title} className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
          <div className="me-auto min-w-0">
            <h2 className="font-display text-lg font-semibold text-fg" aria-live="polite">{title}</h2>
            <p className="text-sm text-fg-2 tabular-nums">{count === 1 ? "1 post" : `${count} posts`}{offset >= 0 && `, ${free} free ${free === 1 ? "slot" : "slots"}`}</p>
          </div>
          <Button size="sm" variant="tertiary" leadingIcon={RiTimeLine} onPress={onTimes}>Posting times</Button>
          {offset !== 0 && <Button size="sm" variant="tertiary" onPress={() => setOffset(0)}>Today</Button>}
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowLeftSLine} aria-label="Previous 7 days" onPress={() => setOffset(offset - 7)} />
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowRightSLine} aria-label="Next 7 days" onPress={() => setOffset(offset + 7)} />
        </div>
        <ol className="grid gap-x-3 gap-y-7 lg:grid-cols-7">
          {days.map((d) => {
            const ahead = Math.round((d.getTime() - today.getTime()) / 86400_000), list = onDay(d), key = d.toDateString();
            const slots = (ahead < 0 ? [] : times).map((t) => slotOn(d, t)).filter((s) => !list.some((b) => fills(b, s)));
            const rows: { at: number; b?: Bundle }[] = [...list.map((b) => ({ at: bundleTime(b), b })), ...slots.map((s) => ({ at: s.getTime() }))].sort((x, y) => x.at - y.at);
            // Dropped beside the slots, a post keeps its time of day.
            const from = dragged && bundleTime(dragged) ? new Date(bundleTime(dragged)) : null;
            const same = from ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), from.getHours(), from.getMinutes()) : new Date(0);
            return (
              <li key={key} {...drop(key, same)} className={cx("min-w-0 rounded-lg transition-shadow", over === key && "ring-2 ring-accent ring-offset-4 ring-offset-surface")}>
                <h3 className={cx("mb-3 border-b pb-2 text-base font-semibold", ahead === 0 ? "text-accent-fg" : "text-fg")}>{ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : short(d)}</h3>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-1">
                  {rows.map(({ at, b }) => {
                    const when = new Date(at), slot = key + at;
                    return (
                      <li key={b?.[0].id ?? slot} className="flex min-w-0 flex-col gap-2">
                        <time dateTime={when.toISOString()} className="text-sm text-fg-2 tabular-nums">{clock(when)}</time>
                        {b ? card(b) : at < Date.now() ? <p className="grid min-h-16 place-items-center rounded-lg bg-muted text-sm text-fg-2">Passed</p> : (
                          <button type="button" {...drop(slot, when)} onClick={() => onNew(when)} aria-label={`Schedule a post for ${short(when)} at ${clock(when)}`}
                            className={cx("grid min-h-28 w-full flex-1 cursor-pointer place-items-center rounded-lg border border-dashed bg-sunken text-sm text-fg-2 transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-fg lg:mb-11.5 lg:aspect-[9/16] lg:flex-none", nativeRing, over === slot ? "border-accent bg-accent-soft text-accent-fg" : "border-fg-3/70")}>
                            <span className="flex flex-col items-center gap-1"><RiAddLine aria-hidden className="size-5" />{over === slot ? "Drop here" : "Add post"}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                  {!rows.length && <li className="text-sm text-fg-2">Nothing here</li>}
                </ul>
              </li>
            );
          })}
        </ol>
      </section>
      {drafts.length > 0 && (
        <Shelf title="Drafts" text="Open a draft to finish it, or drag it onto a free slot to schedule it.">
          {drafts.map((b) => <li key={b[0].id}>{card(b)}</li>)}
        </Shelf>
      )}
    </div>
  );
}

const Shelf = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-4 border-t pt-6">
    <div><h2 className="font-display text-lg font-semibold">{title}</h2><p className="text-sm text-fg-2 max-lg:hidden">{text}</p></div>
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 lg:grid-cols-7">{children}</ul>
  </section>
);
