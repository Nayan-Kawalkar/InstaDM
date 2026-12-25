import { useEffect, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { RiAddLine, RiArrowRightSLine, RiCheckLine } from "@remixicon/react";
import { api } from "../api";
import { ActivityFeed } from "../components/ActivityFeed";
import { Cover, Metric, PageHeader, Path } from "../components/common";
import { autosForMedia, blankAutomation, captionShort, dayLabel, num, plural, rangeStats } from "../lib";
import { Thumb } from "../schedule/Thumb";
import { sortTime, typeName, type ScheduleData } from "../schedule/types";
import { useStore } from "../store";
import type { Field } from "../types";
import { Alert, Button, Card, CardHeader, Disclosure, EmptyState, Segmented, cx, nativeRing } from "../ui";

const RANGES = [{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "90", label: "90 days" }];
const SAVED_RANGE = "instadm_range";
const STAGES: { field: Field; label: string }[] = [
  { field: "comments", label: "Commented a keyword" },
  { field: "openers", label: "Got the first DM" },
  { field: "followPrompts", label: "Asked to follow" },
  { field: "delivered", label: "Received the links" },
];

export default function Overview() {
  const { data, media, go, edit } = useStore();
  const { account, automations, settings, status } = data;
  const active = automations.filter((a) => a.enabled).length;
  const delivered = Object.values(data.stats).some((c) => (c.delivered ?? 0) > 0);
  const webhook = status.appSecret && status.verifyToken;
  const missing = media.items.filter((m) => m.comments > 0 && !autosForMedia(automations, m.id).some((a) => a.enabled)).sort((x, y) => y.comments - x.comments).slice(0, 4);
  const [range, setRange] = useState(() => RANGES.find((r) => r.id === localStorage.getItem(SAVED_RANGE))?.id ?? "30");
  const s = rangeStats(data, Number(range));
  const top = automations
    .map((a) => ({ a, n: s.byAutomation[a.id!] ?? {} }))
    .sort((x, y) => (y.n.comments ?? 0) - (x.n.comments ?? 0) || Number(y.a.enabled) - Number(x.a.enabled))
    .slice(0, 5);

  return (
    <>
      <PageHeader
        title={account.ok ? `@${account.username}` : "Home"}
        description={!account.ok ? "How your auto-DMs are doing." : settings.paused ? "Auto-DMs are paused on this account." : active ? `${plural(active, "auto-DM")} on and replying to ${plural(account.followers_count ?? 0, "follower")}' comments.` : "No auto-DM is switched on yet."}
        actions={<Segmented label="Date range" value={range} options={RANGES} onChange={(v) => { setRange(v); localStorage.setItem(SAVED_RANGE, v); }} />}
      />

      {/* Only what needs attention. Everything else is fine, so it isn't listed. */}
      {data.accountId && !account.ok && <Alert tone="danger" title="Instagram isn't connected, so no DMs are being sent" actions={<Button size="sm" onPress={() => go("accounts")}>Fix in Accounts</Button>}>{account.error ?? "Unknown error"}</Alert>}
      {!webhook && <Alert tone="danger" title="The webhook isn't set up, so comments don't reach InstaDM" actions={<Button size="sm" onPress={() => go("settings")}>See Settings</Button>} />}
      {account.ok && settings.paused && <Alert tone="warning" title="The bot is paused" actions={<Button size="sm" onPress={() => go("settings")}>Turn it back on</Button>}>Comments made while it's paused get no reply.</Alert>}

      {!delivered && <Setup connected={Boolean(data.accountId && account.ok)} created={automations.length > 0} on={active > 0} />}

      <Card as="section" aria-label={`The last ${range} days`} className="overflow-hidden">
        <ol className="grid grid-cols-2 lg:grid-cols-4">
          {STAGES.map(({ field, label }, i) => {
            const [now, was] = [s.total[field], s.before[field]];
            const pct = was ? Math.round(((now - was) / was) * 100) : null;
            const share = s.total.comments ? Math.min(1, now / s.total.comments) : 0;
            return (
              <li key={field} className={cx("relative flex flex-col p-5", i % 2 === 1 && "border-s", i === 2 && "lg:border-s", i > 1 && "border-t lg:border-t-0")}>
                {i > 0 && <RiArrowRightSLine aria-hidden className="absolute -start-2.5 top-6 hidden size-5 rounded-full border bg-surface text-fg-3 lg:block" />}
                <span className="text-sm text-fg-2">{label}</span>
                <span className="mt-1.5 font-display text-3xl font-semibold tabular-nums">{num(now)}</span>
                <span className="mt-1 text-sm text-fg-2">{pct === null ? (now ? "First data in this period" : "Nothing yet") : <><span className={cx("font-medium", pct > 0 ? "text-good" : pct < 0 && "text-bad")}>{pct > 0 ? "+" : ""}{pct}%</span> from {num(was)}</>}</span>
                <span aria-hidden className="mt-4 h-1 overflow-hidden rounded-full bg-muted"><span className={cx("block h-full rounded-full", field === "delivered" ? "bg-chart-2" : "bg-chart-1")} style={{ width: `${share * 100}%` }} /></span>
              </li>
            );
          })}
        </ol>
        <div className="border-t p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <h2 className="font-display text-lg font-semibold">Day by day</h2>
            <ul className="flex gap-4 text-sm text-fg-2"><Legend className="bg-chart-1">Comments</Legend><Legend className="bg-chart-2">Links received</Legend></ul>
          </div>
          <Chart points={s.points} />
          {s.total.comments + s.total.delivered > 0 && (
            <div className="mt-3"><Disclosure title="Show as a table">
              <div className="max-h-72 overflow-auto rounded-md border">
                <table className="w-full text-start text-sm tabular-nums">
                  <caption className="sr-only">Comments and links received per day</caption>
                  <thead className="sticky top-0 bg-sunken text-fg-2"><tr>{["Day", "Comments", "Links received"].map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{h}</th>)}</tr></thead>
                  <tbody>{s.points.filter((p) => p.comments || p.delivered).reverse().map((p) => <tr key={p.day} className="border-t"><th scope="row" className="px-3 py-2 text-start font-normal">{dayLabel(p.day)}</th><td className="px-3 py-2">{num(p.comments)}</td><td className="px-3 py-2">{num(p.delivered)}</td></tr>)}</tbody>
                </table>
              </div>
            </Disclosure></div>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card as="section">
            <CardHeader title="Best auto-DMs" action={<Button size="sm" variant="tertiary" onPress={() => go("automations")}>See all</Button>} />
            {top.length ? (
              <ul className="mt-3 divide-y border-t">
                {top.map(({ a, n }) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => edit(a)} className={cx("flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-start transition-colors hover:bg-hover focus-visible:-outline-offset-2", nativeRing)}>
                      <Cover media={media.items.find((m) => m.id === a.mediaIds[0])} className="h-12 w-9 rounded-sm" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}{!a.enabled && <span className="font-normal text-fg-2"> (off)</span>}</span><Path a={a} /></span>
                      <span className="flex max-sm:hidden"><Metric value={num(n.comments)} label="comments" /></span><Metric value={num(n.delivered)} label="received" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <EmptyState small title="No auto-DMs yet" description="Your best ones are listed here." />}
          </Card>
          {missing.length > 0 && (
            <Card as="section">
              <CardHeader title="Reels with comments but no auto-DM" description="People are commenting. Send them something." />
              <ul className="mt-3 divide-y border-t">
                {missing.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                    <Cover media={m} className="h-12 w-9 rounded-sm" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{captionShort(m, 80)}</span><span className="text-sm text-fg-2">{plural(m.comments, "comment")}</span></span>
                    <Button size="sm" variant="secondary" leadingIcon={RiAddLine} aria-label={`Add an auto-DM to ${captionShort(m)}`} onPress={() => edit(blankAutomation(m))}>Auto-DM</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          {data.accountId && <ComingUp key={data.accountId} account={data.accountId} />}
          <Card as="section">
            <CardHeader title="Latest activity" action={<Button size="sm" variant="tertiary" onPress={() => go("activity")}>See all</Button>} />
            {data.activity.length ? <div className="mt-3 border-t"><ActivityFeed compact events={data.activity.slice(0, 6)} /></div> : <EmptyState small title="Nothing yet" description="DMs the bot sends show up here." />}
          </Card>
        </div>
      </div>
    </>
  );
}

const Legend = ({ className, children }: { className: string; children: string }) => <li className="flex items-center gap-1.5"><span aria-hidden className={cx("h-0.5 w-3.5 rounded-full", className)} />{children}</li>;

const axis = { tickLine: false, axisLine: false, tick: { fontSize: 12, fill: "var(--fg-2)" } };
function Chart({ points }: { points: { day: string; comments: number; delivered: number }[] }) {
  return (
    <div className="h-60" role="img" aria-label="Line chart of comments and links received per day. The table below has the numbers.">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 6, right: 4, bottom: 0, left: -24 }}>
          <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--chart-1)" stopOpacity={0.14} /><stop offset="1" stopColor="var(--chart-1)" stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="day" {...axis} minTickGap={40} tickMargin={8} tickFormatter={(d) => dayLabel(d)} />
          <YAxis {...axis} allowDecimals={false} domain={[0, (max: number) => Math.max(4, Math.ceil(max / 4) * 4)]} />
          <Tooltip cursor={{ stroke: "var(--line-strong)" }} content={(p) => <Tip {...p} />} />
          <Area dataKey="comments" stroke="none" fill="url(#fade)" isAnimationActive={false} tooltipType="none" activeDot={false} />
          <Line name="Comments" dataKey="comments" stroke="var(--chart-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line name="Links received" dataKey="delivered" stroke="var(--chart-2)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
function Tip({ active, payload, label }: Pick<TooltipContentProps, "active" | "payload" | "label">) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md bg-raised px-3 py-2 text-sm shadow-2">
      <p className="text-fg-2">{dayLabel(String(label), { weekday: "short", day: "numeric", month: "short" })}</p>
      {payload.filter((p) => p.name !== "comments").map((p) => <p key={String(p.name)} className="mt-1 flex items-center gap-2"><span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: p.color }} /><span className="flex-1 pe-4">{String(p.name)}</span><span className="font-medium tabular-nums">{num(Number(p.value))}</span></p>)}
    </div>
  );
}

function Setup({ connected, created, on }: { connected: boolean; created: boolean; on: boolean }) {
  const { go } = useStore();
  const steps: { done: boolean; title: string; text: string; action?: [string, () => void] }[] = [
    { done: connected, title: "Connect Instagram", text: "Add your account's access token.", action: ["Open Accounts", () => go("accounts")] },
    { done: created, title: "Create an auto-DM", text: "Pick a reel, a keyword and your links.", action: ["Choose a reel", () => go("reels")] },
    { done: on, title: "Turn it on", text: "It starts replying straight away.", action: ["Open Auto-DMs", () => go("automations")] },
    { done: false, title: "Get a comment", text: "Try it from a second Instagram account." },
  ];
  const next = steps.findIndex((x) => !x.done);
  return (
    <Card as="section">
      <CardHeader title="Send your first auto-DM" />
      <ol className="mt-3 divide-y border-t">
        {steps.map((x, i) => (
          <li key={x.title} aria-current={i === next ? "step" : undefined} className="flex min-h-15 items-center gap-3.5 px-5 py-2.5">
            <span aria-hidden className={cx("grid size-6 shrink-0 place-items-center rounded-full text-sm font-medium", x.done ? "bg-good-soft text-good" : i === next ? "bg-accent text-white" : "bg-muted text-fg-2")}>{x.done ? <RiCheckLine className="size-4" /> : i + 1}</span>
            <span className="min-w-0 flex-1"><span className={cx("block font-medium", x.done && "text-fg-2")}>{x.title}{x.done && <span className="sr-only"> (done)</span>}</span>{!x.done && <span className="block text-sm text-fg-2">{x.text}</span>}</span>
            {i === next && x.action && <Button size="sm" onPress={x.action[1]}>{x.action[0]}</Button>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** The next scheduled posts. Left out if they can't be loaded; the Schedule page says why. */
function ComingUp({ account }: { account: string }) {
  const { go, compose } = useStore();
  const [info, setInfo] = useState<ScheduleData | null>(null);
  useEffect(() => {
    let live = true;
    api<ScheduleData>(`/api/schedule?account=${encodeURIComponent(account)}`).then((d) => live && setInfo(d), () => {});
    return () => { live = false; };
  }, [account]);
  if (!info) return null;
  const next = info.posts.filter((p) => p.status === "scheduled" || p.status === "publishing").sort((a, b) => sortTime(a) - sortTime(b)).slice(0, 3);
  return (
    <Card as="section">
      <CardHeader title="Going out next" action={<Button size="sm" variant="tertiary" onPress={() => (next.length ? go("schedule") : compose(true))}>{next.length ? "See all" : "Schedule a post"}</Button>} />
      {next.length ? (
        <ul className="mt-3 divide-y border-t">
          {next.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-5 py-3">
              <Thumb file={p.files[0]} className="h-12 w-9 rounded-sm" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.title || p.caption || typeName(p)}</span><span className="text-sm text-fg-2">{new Date(sortTime(p)).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}, {typeName(p)}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="px-5 pt-1 pb-5 text-fg-2">Nothing scheduled.</p>}
    </Card>
  );
}
