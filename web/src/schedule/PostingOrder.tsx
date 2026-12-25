import { useState } from "react";
import { bundleFile, bundleName, bundleTime, timeOf, type Bundle } from "./types";
import { PlatformChip } from "./PlatformChip";
import { editable } from "./PostMenu";
import { Thumb } from "./Thumb";
import { Button, Card, CardHeader } from "../ui";

const FIRST = 8;
/** Every half is still waiting for its time, so it can move or come out. */
export const movable = (b: Bundle) => editable(b).length === b.length && b.every((p) => p.status === "scheduled");

interface Props {
  posts: Bundle[]; // what's still to come, soonest first
  dayName: (ms: number) => string;
  busy: boolean;
  onOpen: (b: Bundle) => void;
  onSwap: (b: Bundle, other: Bundle) => void;
  onTakeOut: (b: Bundle) => void;
}

/** What goes out next, in order. Earlier and Later trade times with the neighbour. */
export function PostingOrder({ posts, dayName, busy, onOpen, onSwap, onTakeOut }: Props) {
  const [all, setAll] = useState(false);
  if (!posts.length) return null;
  const canSwap = (b: Bundle, other?: Bundle): other is Bundle => Boolean(other) && movable(b) && movable(other!);
  return (
    <Card as="section">
      <CardHeader title="Posting order" description="What goes out next. Earlier and Later swap times with the post beside it. Take out keeps it as a draft." />
      <ol className="divide-y">
        {posts.slice(0, all ? undefined : FIRST).map((b, i) => {
          const name = bundleName(b), time = bundleTime(b), before = posts[i - 1], after = posts[i + 1];
          return (
            <li key={b[0].group || b[0].id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
              <Thumb file={bundleFile(b)} className="h-20 w-11 rounded-md" />
              <div className="min-w-0 flex-1 basis-3/5 sm:basis-0">
                <p className="line-clamp-2 font-medium text-fg wrap-anywhere">{name}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <span className="text-sm text-fg-2">{dayName(time)}, {timeOf(new Date(time).toISOString())}</span>
                  {b.map((p) => <PlatformChip key={p.id} p={p} />)}
                </div>
              </div>
              <div className="ms-auto flex items-center gap-1">
                {movable(b) ? (
                  <>
                    <Button size="sm" variant="tertiary" isDisabled={busy || !canSwap(b, before)} aria-label={`Post ${name} earlier`} onPress={() => onSwap(b, before)}>Earlier</Button>
                    <Button size="sm" variant="tertiary" isDisabled={busy || !canSwap(b, after)} aria-label={`Post ${name} later`} onPress={() => onSwap(b, after)}>Later</Button>
                    <Button size="sm" variant="secondary" className="ms-1" isDisabled={busy} aria-label={`Take out ${name}`} onPress={() => onTakeOut(b)}>Take out</Button>
                  </>
                ) : editable(b).length > 0 && <Button size="sm" variant="secondary" aria-label={`Edit ${name}`} onPress={() => onOpen(b)}>Edit</Button>}
              </div>
            </li>
          );
        })}
      </ol>
      {posts.length > FIRST && <div className="border-t px-5 py-3"><Button size="sm" variant="tertiary" onPress={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${posts.length}`}</Button></div>}
    </Card>
  );
}
