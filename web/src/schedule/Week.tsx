import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { RiAddLine, RiArrowLeftSLine, RiArrowRightSLine, RiTimeLine } from "@remixicon/react";
import { PostCard, canMove } from "./PostCard";
import type { PostActions } from "./PostMenu";
import { fills, slotOn, startOfDay } from "./slots";
import { bundleTime, timeOf, type Bundle } from "./types";
import { Button, cx, nativeRing } from "../ui";

interface Props extends PostActions { posts: Bundle[]; times: string[]; onNew: (at: Date) => void; onMove: (b: Bundle, at: Date) => void; onTimes: () => void }

const clock = (d: Date) => timeOf(d.toISOString());
const short = (d: Date, month = true) => d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", ...(month && { month: "short" }) });

const WEEK = 7, FURTHEST = 91; // days
/** One day's column, and a draft's. */
const COLUMN = "w-36 shrink-0 snap-start sm:w-40";
const ROW = "flex gap-x-3 overflow-x-auto overscroll-x-contain scroll-smooth motion-reduce:scroll-auto snap-x";

/** The days side by side: what goes out at each posting time, and what's still free. Scroll sideways for more. */
export function Week({ posts, times, onNew, onMove, onTimes, ...actions }: Props) {
  const strip = useRef<HTMLOListElement>(null);
  const [past, setPast] = useState(0); // days before today
  const [ahead, setAhead] = useState(2 * WEEK); // days from today on, more as you scroll
  const [seen, setSeen] = useState({ from: 0, count: WEEK });
  const [dragged, setDragged] = useState<Bundle | null>(null);
  const [over, setOver] = useState("");
  const today = startOfDay(new Date());
  const days = Array.from({ length: past + ahead }, (_, i) => startOfDay(today, i - past));
  const visible = days.slice(seen.from, seen.from + seen.count);
  const planned = posts.filter((b) => bundleTime(b) && !b.every((p) => p.status === "draft"));
  const drafts = posts.filter((b) => b.every((p) => p.status === "draft"));
  const onDay = (d: Date) => planned.filter((b) => startOfDay(new Date(bundleTime(b))).getTime() === d.getTime());
  const free = visible.flatMap((d) => times.map((t) => slotOn(d, t)).filter((s) => s.getTime() > Date.now() && !onDay(d).some((b) => fills(b, s)))).length;
  const count = visible.reduce((n, d) => n + onDay(d).length, 0);
  const fromToday = seen.from - past;
  const title = fromToday === 0 && visible.length > 2 ? `Next ${visible.length} days` : `${short(visible[0])} to ${short(visible.at(-1)!)}`;

  const step = () => { const [a, b] = strip.current!.children as unknown as HTMLElement[]; return b.offsetLeft - a.offsetLeft; };
  const look = () => {
    const el = strip.current;
    if (!el) return;
    const from = Math.min(days.length - 1, Math.round(el.scrollLeft / step())), n = Math.max(1, Math.floor((el.clientWidth + 12) / step()));
    setSeen((x) => (x.from === from && x.count === n ? x : { from, count: n }));
    if (el.scrollLeft + 2 * el.clientWidth > el.scrollWidth) setAhead((x) => Math.min(FURTHEST, x + WEEK));
  };
  useEffect(() => {
    const watch = new ResizeObserver(look);
    watch.observe(strip.current!);
    return () => watch.disconnect();
  }, [past, ahead]);
  // Earlier days are added in front, so stay on the same day, then move back.
  const page = () => step() * seen.count;
  useLayoutEffect(() => {
    if (!past) return;
    const el = strip.current!;
    // Going back starts at the first day, which is now a week in. Some browsers move there themselves.
    el.scrollTo({ left: WEEK * step(), behavior: "instant" });
    el.scrollTo({ left: WEEK * step() - page() });
  }, [past]);
  const back = () => (strip.current!.scrollLeft < 8 ? setPast(past + WEEK) : strip.current!.scrollBy({ left: -page() }));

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
            <p className="text-sm text-fg-2 tabular-nums">{count === 1 ? "1 post" : `${count} posts`}{fromToday >= 0 && `, ${free} free ${free === 1 ? "slot" : "slots"}`}</p>
          </div>
          <Button size="sm" variant="tertiary" leadingIcon={RiTimeLine} onPress={onTimes}>Posting times</Button>
          {fromToday !== 0 && <Button size="sm" variant="tertiary" onPress={() => strip.current!.scrollTo({ left: past * step() })}>Today</Button>}
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowLeftSLine} aria-label="Earlier days" onPress={back} />
          <Button size="sm" iconOnly variant="tertiary" leadingIcon={RiArrowRightSLine} aria-label="Later days" onPress={() => strip.current!.scrollBy({ left: page() })} />
        </div>
        <ol ref={strip} onScroll={look} className={cx(ROW, "relative -mx-1.5 scroll-px-1.5 px-1.5 pt-1.5 pb-4")}>
          {days.map((d) => {
            const away = Math.round((d.getTime() - today.getTime()) / 86400_000), list = onDay(d), key = d.toDateString();
            const slots = (away < 0 ? [] : times).map((t) => slotOn(d, t)).filter((s) => !list.some((b) => fills(b, s)));
            const rows: { at: number; b?: Bundle }[] = [...list.map((b) => ({ at: bundleTime(b), b })), ...slots.map((s) => ({ at: s.getTime() }))].sort((x, y) => x.at - y.at);
            // Dropped beside the slots, a post keeps its time of day.
            const from = dragged && bundleTime(dragged) ? new Date(bundleTime(dragged)) : null;
            const same = from ? new Date(d.getFullYear(), d.getMonth(), d.getDate(), from.getHours(), from.getMinutes()) : new Date(0);
            return (
              <li key={key} {...drop(key, same)} className={cx(COLUMN, "rounded-lg transition-shadow", over === key && "ring-2 ring-accent")}>
                <h3 className={cx("mb-3 border-b pb-2 text-base font-semibold", away === 0 ? "text-accent-fg" : "text-fg")}>{away === 0 ? "Today" : away === 1 ? "Tomorrow" : short(d)}</h3>
                <ul className="grid gap-y-5">
                  {rows.map(({ at, b }) => {
                    const when = new Date(at), slot = key + at;
                    return (
                      <li key={b?.[0].id ?? slot} className="flex min-w-0 flex-col gap-2">
                        <time dateTime={when.toISOString()} className="text-sm text-fg-2 tabular-nums">{clock(when)}</time>
                        {b ? card(b) : at < Date.now() ? <p className="grid min-h-16 place-items-center rounded-lg bg-muted text-sm text-fg-2">Passed</p> : (
                          <button type="button" {...drop(slot, when)} onClick={() => onNew(when)} aria-label={`Schedule a post for ${short(when)} at ${clock(when)}`}
                            className={cx("mb-11.5 grid aspect-[4/5] w-full cursor-pointer place-items-center rounded-lg border border-dashed bg-sunken text-sm text-fg-2 transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-fg lg:aspect-[9/16]", nativeRing, over === slot ? "border-accent bg-accent-soft text-accent-fg" : "border-fg-3/70")}>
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
          {drafts.map((b) => <li key={b[0].id} className={COLUMN}>{card(b)}</li>)}
        </Shelf>
      )}
    </div>
  );
}

const Shelf = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-4 border-t pt-6">
    <div><h2 className="font-display text-lg font-semibold">{title}</h2><p className="text-sm text-fg-2 max-lg:hidden">{text}</p></div>
    <ul className={cx(ROW, "-mx-1.5 scroll-px-1.5 px-1.5 pt-1.5 pb-4")}>{children}</ul>
  </section>
);
