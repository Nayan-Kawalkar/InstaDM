import { useLayoutEffect, useRef, useState } from "react";
import { dayLabel, num } from "../lib";

interface Point { day: string; comments: number; delivered: number }
const H = 240, LEFT = 32, RIGHT = 8, TOP = 8, BOTTOM = 26;
const LINES = [{ key: "comments", name: "Comments", color: "var(--chart-1)" }, { key: "delivered", name: "Links received", color: "var(--chart-2)" }] as const;

/** Two lines over the days, with the numbers of the day under the pointer. */
export function DayChart({ points }: { points: Point[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current!, measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const max = Math.max(4, Math.ceil(Math.max(0, ...points.map((p) => Math.max(p.comments, p.delivered))) / 4) * 4);
  const last = Math.max(1, points.length - 1), inner = Math.max(1, width - LEFT - RIGHT), floor = H - BOTTOM;
  const x = (i: number) => LEFT + (i / last) * inner, y = (n: number) => floor - (n / max) * (floor - TOP);
  const path = (key: "comments" | "delivered") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(inner / 80)))); // days between labels
  const i = at === null ? null : Math.min(at, points.length - 1), day = i === null ? null : points[i];
  return (
    <div ref={box} className="relative h-60" onPointerLeave={() => setAt(null)}
      onPointerMove={(e) => setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / inner) * last))))}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label="Line chart of comments and links received per day. The table below has the numbers." className="block text-xs">
          <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.14} /><stop offset="1" stopColor="var(--chart-1)" stopOpacity={0} /></linearGradient></defs>
          {[0, 1, 2, 3, 4].map((n) => (
            <g key={n}>
              <line x1={LEFT} x2={width - RIGHT} y1={y((max / 4) * n)} y2={y((max / 4) * n)} stroke="var(--line)" />
              <text x={LEFT - 8} y={y((max / 4) * n)} dy="0.32em" textAnchor="end" fill="var(--fg-2)" className="tabular-nums">{num((max / 4) * n)}</text>
            </g>
          ))}
          {points.map((p, n) => n % every === 0 && x(n) < width - 24 && <text key={p.day} x={x(n)} y={H - 6} textAnchor={n ? "middle" : "start"} fill="var(--fg-2)">{dayLabel(p.day)}</text>)}
          <path d={`${path("comments")}L${x(points.length - 1)},${floor}L${LEFT},${floor}Z`} fill="url(#fade)" />
          {i !== null && <line x1={x(i)} x2={x(i)} y1={TOP} y2={floor} stroke="var(--line-strong)" />}
          {LINES.map((l) => <path key={l.key} d={path(l.key)} fill="none" stroke={l.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
          {day && LINES.map((l) => <circle key={l.key} cx={x(i!)} cy={y(day[l.key])} r={4} fill={l.color} stroke="var(--surface)" strokeWidth={2} />)}
        </svg>
      )}
      {day && (
        <div className="pointer-events-none absolute top-2 w-40 rounded-md bg-raised px-3 py-2 text-sm shadow-2" style={x(i!) > width / 2 ? { right: width - x(i!) + 12 } : { left: x(i!) + 12 }}>
          <p className="text-fg-2">{dayLabel(day.day, { weekday: "short", day: "numeric", month: "short" })}</p>
          {LINES.map((l) => <p key={l.key} className="mt-1 flex items-center gap-2"><span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: l.color }} /><span className="flex-1">{l.name}</span><span className="font-medium tabular-nums">{num(day[l.key])}</span></p>)}
        </div>
      )}
    </div>
  );
}
