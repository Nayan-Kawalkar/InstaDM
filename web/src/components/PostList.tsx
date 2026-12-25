// The list of posts with their numbers, on the Instagram and YouTube pages.
import { useState, type ReactNode } from "react";
import { RiExternalLinkLine, RiSearchLine } from "@remixicon/react";
import { short, timeAgo } from "../lib";
import { Badge, Card, EmptyState, SearchField, Select, cx, nativeRing } from "../ui";
import { Toolbar } from "./common";

export type Measure = "views" | "likes" | "comments" | "shares" | "saves";
const LABEL: Record<Measure, string> = { views: "Views", likes: "Likes", comments: "Comments", shares: "Shares", saves: "Saves" };

export interface Item { id: string; title: string; permalink: string; timestamp: string; kind: string; cover: ReactNode; numbers: Partial<Record<Measure, number | null>>; badge?: ReactNode; action?: ReactNode; public?: boolean }

/** Big numbers side by side. */
export const Totals = ({ label, items }: { label: string; items: { label: string; value: number | null | undefined }[] }) => (
  <Card as="section" aria-label={label} className="overflow-hidden">
    <dl className="-mb-px -ms-px flex flex-wrap">
      {items.filter((x) => x.value !== undefined).map((x) => (
        <div key={x.label} className="min-w-36 flex-1 border-s border-b px-5 py-4">
          <dt className="text-sm text-fg-2">{x.label}</dt>
          <dd className="mt-1 font-display text-2xl font-semibold tabular-nums">{x.value === null ? "Hidden" : short(x.value!)}</dd>
        </div>
      ))}
    </dl>
  </Card>
);

const median = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

export function PostList({ items, measures, noun, filter }: { items: Item[]; measures: Measure[]; noun: string; filter?: ReactNode }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Measure | "new">("new");
  const by = sort !== "new" && measures.includes(sort) ? sort : "new";
  const q = query.toLowerCase().trim();
  const list = items.filter((x) => !q || x.title.toLowerCase().includes(q)).sort((a, b) => (by === "new" ? Date.parse(b.timestamp) - Date.parse(a.timestamp) : (b.numbers[by] ?? -1) - (a.numbers[by] ?? -1)));
  // What a post here normally gets, so a hit stands out.
  const seen = items.filter((x) => x.public !== false).flatMap((x) => x.numbers.views ?? []);
  const usual = seen.length >= 5 ? median(seen) : 0;
  return (
    <>
      <Toolbar>
        {filter}
        <SearchField aria-label={`Search ${noun}`} placeholder={`Search ${noun}`} value={query} onChange={setQuery} className="min-w-40 flex-1 sm:max-w-64" />
        <div className="sm:ms-auto"><Select aria-label="Sort by" value={by} onChange={(k) => setSort(k as Measure | "new")} options={[{ id: "new", label: "Newest first" }, ...measures.map((m) => ({ id: m, label: `Most ${LABEL[m].toLowerCase()}` }))]} /></div>
      </Toolbar>
      {list.length ? (
        <Card>
          <ul className="divide-y">
            {list.map((x) => {
              const times = usual && x.numbers.views ? x.numbers.views / usual : 0;
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3.5 sm:px-5 lg:flex-nowrap">
                  <div className="flex min-w-0 flex-1 basis-full items-center gap-4 lg:basis-0">
                    {x.cover}
                    <div className="min-w-0 flex-1">
                      <a href={x.permalink} target="_blank" rel="noopener" className={cx("group line-clamp-2 rounded-sm font-medium wrap-anywhere hover:underline", nativeRing)}>{x.title}<RiExternalLinkLine aria-label="(opens in a new tab)" className="ms-1.5 inline size-3.5 text-fg-3" /></a>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-fg-2">{x.kind}, {timeAgo(x.timestamp)}{x.badge}{times >= 2 && <Badge tone="good">{times.toFixed(1)}× your usual views</Badge>}</p>
                    </div>
                  </div>
                  <dl className="flex gap-x-4 max-sm:w-full max-sm:justify-between sm:gap-x-5">
                    {measures.map((m) => <div key={m} className="flex flex-col-reverse sm:min-w-13 lg:items-end"><dt className="text-xs text-fg-2">{LABEL[m]}</dt><dd className="font-medium tabular-nums">{x.numbers[m] == null ? <span aria-label="Not available">–</span> : short(x.numbers[m]!)}</dd></div>)}
                  </dl>
                  {x.action && <div className="ms-auto">{x.action}</div>}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : <EmptyState icon={RiSearchLine} title={`No ${noun} match`} description="Try another word or filter." />}
    </>
  );
}
