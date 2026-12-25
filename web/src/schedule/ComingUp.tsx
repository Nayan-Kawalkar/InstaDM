import { api } from "../api";
import { recall, remember } from "../cache";
import { useEffect, useState } from "react";
import { useStore } from "../store";
import { Button, Card, CardHeader } from "../ui";
import { PlatformChip } from "./PlatformChip";
import { Thumb } from "./Thumb";
import { bundleFile, bundleName, bundleTime, bundles, platformOf, type Platform, type ScheduleData } from "./types";

const name = (account: string | null) => "schedule:" + account;
/** The schedule as last seen, to show while it loads. */
export const lastSchedule = (account: string | null) => (account ? recall<ScheduleData>(name(account)) : null);
export const keepSchedule = (info: ScheduleData) => remember(name(info.accountId), info);

/** The account's schedule. Null until it's here, or if it can't be loaded; the Schedule page says why. */
export function useSchedule() {
  const { data: { accountId } } = useStore();
  const [info, setInfo] = useState(() => lastSchedule(accountId));
  useEffect(() => {
    let live = true;
    setInfo(lastSchedule(accountId));
    if (accountId) api<ScheduleData>(`/api/schedule?account=${encodeURIComponent(accountId)}`).then((d) => {
      keepSchedule(d);
      if (live) setInfo(d);
    }, () => {});
    return () => { live = false; };
  }, [accountId]);
  return info;
}

/** What goes out next, and anything that failed. For one platform, or for both. */
export function ComingUp({ info, platform }: { info: ScheduleData | null; platform?: Platform }) {
  const { go, compose } = useStore();
  if (!info) return null;
  const list = bundles(info.posts.filter((p) => !platform || platformOf(p) === platform));
  const failed = list.filter((b) => b.some((p) => p.status === "failed"));
  const next = list.filter((b) => !failed.includes(b) && b.some((p) => p.status === "scheduled" || p.status === "publishing")).sort((a, b) => bundleTime(a) - bundleTime(b));
  const rows = [...failed, ...next].slice(0, 3);
  return (
    <Card as="section">
      <CardHeader title={failed.length ? "Failed and upcoming" : "Going out next"} action={<Button size="sm" variant="tertiary" onPress={() => (rows.length ? go("schedule") : compose(true))}>{rows.length ? "See all" : "Schedule a post"}</Button>} />
      {rows.length ? (
        <ul className="mt-3 divide-y border-t">
          {rows.map((b) => (
            <li key={b[0].id} className="flex items-center gap-3 px-5 py-3">
              <Thumb file={bundleFile(b)} className="h-12 w-9 rounded-sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{bundleName(b)}</span>
                <span className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-fg-2">{new Date(bundleTime(b)).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}{b.map((p) => <PlatformChip key={p.id} p={p} />)}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 pt-1 pb-5 text-fg-2">Nothing scheduled.</p>}
    </Card>
  );
}
