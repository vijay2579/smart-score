import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import { useGetAdminTrafficQuery, useGetAdsenseReadinessQuery } from "../../store/contentApi";
import { EMPTY_STATE } from "../../styles/ui";
import { READINESS_STATUS, buildAdsenseChecklist, summarizeChecklist } from "../../utils/adsenseReadiness";
import { formatDate } from "../../utils/date";
import {
  TRAFFIC_PRESETS,
  TRAFFIC_SOURCE_LABELS,
  bounceRate,
  customRangeFromDates,
  formatDayIST,
  formatDuration,
  percentChange,
} from "../../utils/trafficSource";

const DEVICE_OPTIONS = [
  { value: "", label: "All devices" },
  { value: "mobile", label: "Mobile" },
  { value: "tablet", label: "Tablet" },
  { value: "desktop", label: "Desktop" },
];

const STATUS_TONE = {
  [READINESS_STATUS.done]: "border-emerald-200 bg-emerald-50 text-emerald-700",
  [READINESS_STATUS.in_progress]: "border-amber-200 bg-amber-50 text-amber-700",
  [READINESS_STATUS.todo]: "border-slate-200 bg-slate-50 text-slate-600",
};

function Chip({ on, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${
        on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300"
      }`}
    >
      {children}
    </button>
  );
}

function Change({ value, invert = false }) {
  if (value == null) return <span className="text-[10px] font-medium text-slate-500">new</span>;
  if (value === 0) return <span className="text-[10px] font-medium text-slate-500">same as before</span>;
  const good = invert ? value < 0 : value > 0;
  return (
    <span className={`text-[10px] font-semibold ${good ? "text-emerald-600" : "text-rose-600"}`}>
      {value > 0 ? "▲" : "▼"} {Math.abs(value)}% vs previous
    </span>
  );
}

function Kpi({ label, value, sub, children, tone = "text-slate-900" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`text-2xl font-bold leading-tight ${tone}`}>{value}</p>
      {sub ? <p className="text-[11px] text-slate-500">{sub}</p> : null}
      {children}
    </div>
  );
}

function BreakdownCard({ title, rows = [], labelFor = (n) => n, emptyText = "No data yet." }) {
  const max = Math.max(1, ...rows.map((r) => Number(r.views) || 0));
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500">{emptyText}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map((r) => (
            <li key={r.name} className="relative overflow-hidden rounded-md bg-slate-50/80 px-2.5 py-1.5 text-xs">
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-md bg-blue-100/70"
                style={{ width: `${((Number(r.views) || 0) / max) * 100}%` }}
              />
              <span className="relative flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={r.name}>
                  {labelFor(r.name)}
                </span>
                <span className="shrink-0 text-slate-600">
                  {r.views} views · {r.visitors} {r.visitors === 1 ? "visitor" : "visitors"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-800">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} style={{ color: p.color }}>
          {p.name}: <b>{p.value}</b>
        </p>
      ))}
    </div>
  );
}

function AdSenseReadiness({ readiness, loading }) {
  const checklist = useMemo(
    () =>
      buildAdsenseChecklist(readiness ?? {}, {
        hostname: window.location.hostname,
        hasPrivacyPolicy: true,
        hasTerms: true,
      }),
    [readiness],
  );
  const summary = summarizeChecklist(checklist);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold text-slate-900">AdSense readiness</h2>
        <p className="text-xs text-slate-500">
          {summary[READINESS_STATUS.done]} ready · {summary[READINESS_STATUS.in_progress]} in progress ·{" "}
          {summary[READINESS_STATUS.todo]} to do
        </p>
      </div>
      {loading ? (
        <div className="flex justify-center py-4">
          <Loader size="sm" label="Loading…" />
        </div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Kpi label="Days tracked" value={readiness?.daysTracked ?? 0} sub={readiness?.firstDay ? `since ${formatDate(readiness.firstDay)}` : "not started"} />
            <Kpi label="Views / day (7d)" value={Math.round(readiness?.viewsDaily7 ?? 0)} tone="text-blue-700" />
            <Kpi label="Visitors (28d)" value={readiness?.visitors28 ?? 0} sub={`${readiness?.newVisitors28 ?? 0} new`} tone="text-violet-700" />
            <Kpi label="Avg time / page" value={formatDuration(readiness?.avgSeconds)} sub="last 28 days" tone="text-amber-700" />
          </div>
          <ul className="grid gap-2 md:grid-cols-2">
            {checklist.map((item) => (
              <li key={item.id} className="rounded-lg border border-slate-200 p-2.5">
                <div className="flex items-start gap-2">
                  <span className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_TONE[item.status]}`}>
                    {item.status}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                    <p className="text-[11px] text-slate-500">{item.detail}</p>
                    {!item.manual && item.status !== READINESS_STATUS.done ? (
                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.round(item.progress * 100)}%` }} />
                      </div>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-500">
            Bot and crawler visits are filtered out of every number on this page
            {readiness?.botsFiltered28 ? ` (${readiness.botsFiltered28} filtered in the last 28 days)` : ""}.
            Your own admin browsing is excluded unless you turn on “Include admin traffic”.
          </p>
        </>
      )}
    </section>
  );
}

export default function AdminTrafficPage() {
  const [preset, setPreset] = useState("today");
  const [device, setDevice] = useState("");
  const [includeAdmin, setIncludeAdmin] = useState(false);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const custom = preset === "custom" ? customRangeFromDates(fromDate, toDate) : null;
  const { data, isLoading, isFetching, isError, error } = useGetAdminTrafficQuery(
    {
      preset,
      start: custom?.start ?? null,
      end: custom?.end ?? null,
      device,
      includeAdmin,
    },
    { skip: preset === "custom" && !custom },
  );
  const readinessQuery = useGetAdsenseReadinessQuery();

  const ov = data?.overview ?? {};
  const prev = data?.previousOverview ?? {};
  const sessions = Number(ov.sessions) || 0;
  const pagesPerSession = sessions ? Math.round(((Number(ov.page_views) || 0) / sessions) * 10) / 10 : 0;
  const visitors = Number(ov.visitors) || 0;
  const newShare = visitors ? Math.round(((Number(ov.new_visitors) || 0) / visitors) * 100) : 0;
  const signedInShare = Number(ov.page_views) ? Math.round(((Number(ov.signed_in_views) || 0) / Number(ov.page_views)) * 100) : 0;
  const isHourly = (data?.hourly ?? []).length > 0;
  const chartData = useMemo(() => {
    if (!data) return [];
    if (isHourly) {
      return data.hourly.map((h) => ({ label: `${h.hour.slice(11, 13)}:00`, visitors: h.visitors, page_views: h.page_views }));
    }
    return data.daily.map((d) => ({ label: formatDate(d.day), visitors: d.visitors, page_views: d.page_views, sessions: d.sessions }));
  }, [data, isHourly]);

  // Range end is "now", so show only the day for it.
  const rangeLabel = data?.range
    ? `${formatDayIST(data.range.start)} – ${formatDayIST(data.range.end)}`
    : "";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4 sm:px-5">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Traffic &amp; visitors</h1>
        <p className="text-xs text-slate-500">
          Every page view by signed-in and anonymous visitors, with how many people visited and what they opened. Use it to
          judge traffic before adding AdSense.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TRAFFIC_PRESETS.map((o) => (
          <Chip key={o.value} on={preset === o.value} onClick={() => setPreset(o.value)}>
            {o.label}
          </Chip>
        ))}
        <Chip on={preset === "custom"} onClick={() => setPreset("custom")}>
          Custom
        </Chip>
        {preset === "custom" ? (
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
            <input
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2"
              aria-label="From date"
            />
            to
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => setToDate(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2"
              aria-label="To date"
            />
            {!custom ? <span className="text-[11px] text-amber-700">Pick both dates (end on or after start).</span> : null}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {DEVICE_OPTIONS.map((o) => (
          <Chip key={o.value} on={device === o.value} onClick={() => setDevice(o.value)}>
            {o.label}
          </Chip>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={includeAdmin} onChange={(e) => setIncludeAdmin(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
          Include admin traffic
        </label>
      </div>

      {isError ? (
        <Banner variant="error">{error?.message || "Could not load traffic."}</Banner>
      ) : isLoading ? (
        <div className="flex justify-center py-10">
          <Loader label="Loading traffic…" />
        </div>
      ) : (
        <>
          <p className="text-[11px] text-slate-500">
            {rangeLabel} · times in IST
            {data?.botsFiltered ? ` · ${data.botsFiltered} bot visits filtered` : ""}
          </p>

          <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 ${isFetching ? "opacity-60" : ""}`}>
            <Kpi label="Visitors" value={visitors} tone="text-blue-700">
              <Change value={percentChange(visitors, prev.visitors)} />
            </Kpi>
            <Kpi label="Page views" value={Number(ov.page_views) || 0}>
              <Change value={percentChange(ov.page_views, prev.page_views)} />
            </Kpi>
            <Kpi label="Sessions" value={sessions} sub={`${pagesPerSession} pages / session`}>
              <Change value={percentChange(sessions, prev.sessions)} />
            </Kpi>
            <Kpi label="New vs returning" value={`${newShare}%`} sub={`${ov.new_visitors ?? 0} new`} tone="text-violet-700" />
            <Kpi label="Avg time / page" value={formatDuration(ov.avg_seconds)} sub={`session ${formatDuration(ov.avg_session_seconds)}`} tone="text-amber-700" />
            <Kpi label="Bounce rate" value={`${bounceRate(ov)}%`} sub={`${signedInShare}% signed-in views`} />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {isHourly ? "Visitors by hour" : "Visitors and page views by day"}
              </p>
              <span className="text-[10px] text-slate-500">
                <span className="mr-3 inline-block h-2 w-2 rounded-full bg-blue-500" />
                visitors
                <span className="ml-3 mr-1 inline-block h-2 w-2 rounded-full bg-sky-300" />
                page views
              </span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
                  <defs>
                    <linearGradient id="trafficVisitors" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="page_views" name="Page views" stroke="#7dd3fc" fill="#e0f2fe" strokeWidth={2} isAnimationActive={false} />
                  <Area type="monotone" dataKey="visitors" name="Visitors" stroke="#3b82f6" fill="url(#trafficVisitors)" strokeWidth={2} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Pages viewed</p>
            {(data?.pages ?? []).length === 0 ? (
              <div className={`${EMPTY_STATE} text-sm`}>
                No page views in this period yet. Views are recorded from the moment a visitor opens the app.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="py-1.5 pr-2 font-semibold">Page</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Views</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Visitors</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Avg time</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Scroll</th>
                      <th className="py-1.5 pl-2 text-right font-semibold">Bounced</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.pages.map((p) => (
                      <tr key={p.path} className="hover:bg-slate-50">
                        <td className="max-w-[320px] py-1.5 pr-2">
                          <p className="truncate font-medium text-slate-800" title={p.title || p.path}>
                            {p.title || p.path}
                          </p>
                          <p className="truncate text-[10px] text-slate-500" title={p.path}>
                            {p.path}
                          </p>
                        </td>
                        <td className="px-2 py-1.5 text-right font-semibold text-slate-900">{p.views}</td>
                        <td className="px-2 py-1.5 text-right text-slate-700">{p.visitors}</td>
                        <td className="px-2 py-1.5 text-right text-slate-700">{formatDuration(p.avgSeconds)}</td>
                        <td className="px-2 py-1.5 text-right text-slate-700">{p.scroll ? `${p.scroll}%` : "—"}</td>
                        <td className="py-1.5 pl-2 text-right text-slate-700">{p.bounced}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            <BreakdownCard title="Traffic sources" rows={data?.sources ?? []} labelFor={(n) => TRAFFIC_SOURCE_LABELS[n] ?? n} />
            <BreakdownCard
              title="Top referrers"
              rows={data?.referrers ?? []}
              emptyText="No website or app links back to the app in this period."
            />
            <BreakdownCard title="Devices" rows={data?.devices ?? []} />
            <BreakdownCard title="Operating systems" rows={data?.os ?? []} />
            <BreakdownCard title="Browsers" rows={data?.browsers ?? []} />
            <BreakdownCard title="Countries" rows={data?.countries ?? []} emptyText="Country is only known when the hosting platform passes it through." />
          </div>

          <AdSenseReadiness readiness={readinessQuery.data} loading={readinessQuery.isLoading} />
        </>
      )}
    </div>
  );
}
