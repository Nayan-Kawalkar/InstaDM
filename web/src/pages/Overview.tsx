import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Alert, Button, Card, CardHeader, ChartCard, ChartTooltip, Disclosure, EmptyState, FunnelChartCard, SERIES_SWATCH, StatCards, StatusDot, Stepper, Table, TableBody, TableCell, TableColumn, TableHeader, TableRow, chartColors, quietAxis, seriesColor, type Stat } from "@windesign-ds/react";
import { RiAddLine, RiChat3Fill, RiFilmLine, RiLinkM, RiSendPlaneFill, RiUserAddFill } from "@remixicon/react";
import { ActivityFeed } from "../components/ActivityFeed";
import { CheckRow, Cover, Metric, PageHeader, Segmented } from "../components/common";
import { autosForMedia, blankAutomation, captionShort, dayLabel, num, plural, rangeStats, scopeSummary } from "../lib";
import { useStore } from "../store";
import type { Field } from "../types";

const RANGES = [{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }, { id: "90", label: "90 days" }];
const SAVED_RANGE = "instadm_range";

export default function Overview() {
  const { data, media, go, edit } = useStore();
  const [range, setRange] = useState(() => RANGES.find((r) => r.id === localStorage.getItem(SAVED_RANGE))?.id ?? "30");
  const s = rangeStats(data, Number(range));
  const { account, automations, settings, status } = data;
  const active = automations.filter((a) => a.enabled).length;
  const delivered = Object.values(data.stats).some((c) => (c.delivered ?? 0) > 0);

  const stat = (field: Field, label: string, icon: Stat["icon"], tone: Stat["tone"], hint: string): Stat => {
    const [now, was] = [s.total[field], s.before[field]];
    const pct = was ? Math.round(((now - was) / was) * 100) : null;
    return { icon, label, tone, hint, value: num(now), caption: was ? `${num(was)} before` : "No earlier data", delta: pct === null ? (now ? "New" : "0%") : `${pct > 0 ? "+" : ""}${pct}%`, deltaColor: !pct ? "neutral" : pct > 0 ? "lime" : "rose" };
  };

  const step = !data.accountId || !account.ok ? "connect" : !automations.length ? "create" : !active ? "on" : "first";
  const top = automations
    .map((a) => ({ a, n: s.byAutomation[a.id!] ?? {} }))
    .sort((x, y) => (y.n.comments ?? 0) - (x.n.comments ?? 0) || Number(y.a.enabled) - Number(x.a.enabled))
    .slice(0, 5);
  const missing = media.items.filter((m) => m.comments > 0 && !autosForMedia(automations, m.id).some((a) => a.enabled)).sort((x, y) => y.comments - x.comments).slice(0, 4);
  const stages = [{ label: "Comments", value: s.total.comments }, { label: "Opening DM", value: s.total.openers }, { label: "Links delivered", value: s.total.delivered }];
  const isFunnel = s.total.delivered > 0 && stages.every((x, i) => !i || x.value <= stages[i - 1].value);

  return (
    <>
      <PageHeader
        title="Overview"
        description={account.ok ? `How @${account.username}'s auto-DMs are doing.` : "How your auto-DMs are doing."}
        actions={
          <>
            <Segmented label="Date range" value={range} options={RANGES} onChange={(v) => { setRange(v); localStorage.setItem(SAVED_RANGE, v); }} />
            <Button leadingIcon={RiAddLine} isDisabled={!data.accountId} onPress={() => edit(blankAutomation())}>New auto-DM</Button>
          </>
        }
      />

      {data.accountId && !account.ok && (
        <Alert tone="danger" title="Instagram isn't connected, so no DMs are being sent" actions={<Button size="sm" onPress={() => go("accounts")}>Fix in Accounts</Button>}>
          {account.error ?? "Unknown error"}
        </Alert>
      )}

      {!delivered && (
        <Card as="section">
          <CardHeader title="Get your first auto-DM out" description="Finish these steps and InstaDM replies for you." action={
            step === "connect" ? <Button size="sm" onPress={() => go("accounts")}>Connect Instagram</Button>
            : step === "create" ? <Button size="sm" onPress={() => go("reels")}>Choose a reel</Button>
            : step === "on" ? <Button size="sm" onPress={() => go("automations")}>Turn one on</Button> : undefined} />
          <div className="px-5 pt-4 pb-5">
            <Stepper aria-label="Setup" currentStep={step} steps={[{ id: "connect", label: "Connect Instagram" }, { id: "create", label: "Create an auto-DM" }, { id: "on", label: "Turn it on" }, { id: "first", label: "Get a comment" }]} />
          </div>
        </Card>
      )}

      <StatCards variant="footer" stats={[
        stat("comments", "Keyword comments", RiChat3Fill, "blue", "Comments that contained one of your keywords."),
        stat("openers", "Opening DMs", RiSendPlaneFill, "purple", "First messages sent, with a button to tap."),
        stat("followPrompts", "Asked to follow", RiUserAddFill, "orange", "Times someone who doesn't follow you yet was asked to."),
        stat("delivered", "Links delivered", RiLinkM, "emerald", "People who got your message and links."),
      ]} />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0 xl:col-span-2">
          <ChartCard
            title="Comments and deliveries"
            value={num(s.total.comments)}
            caption={`keyword comments in the last ${range} days`}
            legend={[{ label: "Comments", swatch: SERIES_SWATCH[0] }, { label: "Links delivered", swatch: SERIES_SWATCH[1] }]}
            summary={`${plural(s.total.comments, "keyword comment")} and ${plural(s.total.delivered, "delivery").replace("deliverys", "deliveries")} in the last ${range} days.`}
            footer={s.total.comments + s.total.delivered > 0 && (
              <Disclosure title="Show as a table" className="border-b-0">
                <Table aria-label="Comments and deliveries per day" size="sm" stickyHeader containerClassName="max-h-72">
                  <TableHeader><TableColumn isRowHeader>Day</TableColumn><TableColumn>Comments</TableColumn><TableColumn>Links delivered</TableColumn></TableHeader>
                  <TableBody>
                    {s.points.filter((p) => p.comments || p.delivered).reverse().map((p) => (
                      <TableRow key={p.day} id={p.day}><TableCell>{dayLabel(p.day)}</TableCell><TableCell>{num(p.comments)}</TableCell><TableCell>{num(p.delivered)}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Disclosure>
            )}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={s.points} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke={chartColors.grid} />
                <XAxis dataKey="day" {...quietAxis} minTickGap={36} tickFormatter={(d) => dayLabel(d)} />
                <YAxis {...quietAxis} allowDecimals={false} domain={[0, (max: number) => Math.max(4, max)]} />
                <Tooltip cursor={{ stroke: chartColors.cursor }} content={<ChartTooltip formatValue={num} formatLabel={(d) => dayLabel(String(d), { weekday: "short", day: "numeric", month: "short" })} />} />
                <Line name="Comments" dataKey="comments" stroke={seriesColor(1)} strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line name="Links delivered" dataKey="delivered" stroke={seriesColor(2)} strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <Card as="section">
          <CardHeader title="Health" />
          <ul className="px-5 pt-1 pb-3">
            <CheckRow ok={account.ok} title={account.ok ? "Instagram connected" : "Instagram not connected"}>{account.ok ? `${plural(account.followers_count ?? 0, "follower")} · ${plural(account.media_count ?? 0, "post")}` : "Update the token in Accounts"}</CheckRow>
            <CheckRow ok={status.appSecret && status.verifyToken} title={status.appSecret && status.verifyToken ? "Webhook secured" : "Webhook not set up"}>{status.appSecret && status.verifyToken ? "Only real Instagram events are accepted" : "See Connection in Settings"}</CheckRow>
            <CheckRow ok={active > 0} title={active ? "Auto-DMs on" : "No auto-DM is on"}>{active ? `${active} of ${automations.length} switched on` : "Switch one on to start"}</CheckRow>
            <CheckRow ok={!settings.paused} title={settings.paused ? "Bot paused" : "Bot running"}>{settings.paused ? "Turn it back on in Settings" : "Replying to comments"}</CheckRow>
          </ul>
        </Card>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 xl:col-span-2">
          {isFunnel && <FunnelChartCard title="From comment to link" data={stages} className="w-full" />}
          <Card as="section">
            <CardHeader title="Top auto-DMs" action={<Button size="sm" variant="tertiary" onPress={() => go("automations")}>See all</Button>} />
            {top.length ? (
              <ul className="mt-3">
                {top.map(({ a, n }) => (
                  <li key={a.id} className="border-t border-line">
                    <button type="button" onClick={() => edit(a)} className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-start hover:bg-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
                      <StatusDot color={a.enabled ? "green" : "yellow"} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body-md-strong text-fg">{a.name}</span>
                        <span className="block truncate text-body-sm text-fg-secondary">{a.trigger.keywords.slice(0, 3).join(", ") || "Any comment"} · {scopeSummary(a)}{a.enabled ? "" : " · off"}</span>
                      </span>
                      <Metric value={num(n.comments)} label="comments" />
                      <Metric value={num(n.delivered)} label="delivered" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : <EmptyState size="sm" title="No auto-DMs yet" description="They're ranked here once you create one." />}
          </Card>
        </div>
        <Card as="section">
          <CardHeader title="Recent activity" action={<Button size="sm" variant="tertiary" onPress={() => go("activity")}>See all</Button>} />
          {data.activity.length ? <ActivityFeed compact events={data.activity.slice(0, 6)} /> : <EmptyState size="sm" title="Nothing yet" description="DMs the bot sends show up here." />}
        </Card>
      </div>

      {missing.length > 0 && (
        <Card as="section">
          <CardHeader title="Reels missing an auto-DM" description="Your most commented reels that don't send anything yet." />
          <ul className="grid gap-3 px-5 pb-5 sm:grid-cols-2 xl:grid-cols-4">
            {missing.map((m) => (
              <li key={m.id} className="flex items-center gap-3 rounded-surface border border-line p-3">
                <Cover media={m} className="h-18 w-12 rounded-control-sm" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-body-sm-strong text-fg">{captionShort(m, 60)}</p>
                  <p className="text-caption text-fg-secondary">{plural(m.comments, "comment")}</p>
                  <Button size="xs" variant="secondary" leadingIcon={RiFilmLine} className="mt-2" onPress={() => edit(blankAutomation(m))}>Add auto-DM</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
