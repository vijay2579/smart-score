import { useMemo, useState } from "react";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import {
  useGetAdminUserActivityQuery,
  useGetAdminUserActivityTimelineQuery,
} from "../../store/contentApi";
import { EMPTY_STATE } from "../../styles/ui";
import { formatDateTimeOrDash } from "../../utils/date";

const RANGE_OPTIONS = [
  { value: 1, label: "24 hours" },
  { value: 7, label: "7 days" },
  { value: 30, label: "30 days" },
];

const DEVICE_OPTIONS = [
  { value: "", label: "All devices" },
  { value: "mobile", label: "Mobile" },
  { value: "tablet", label: "Tablet" },
  { value: "desktop", label: "Desktop" },
];

const DEVICE_TONE = {
  mobile: "bg-violet-50 text-violet-700 border-violet-200",
  tablet: "bg-amber-50 text-amber-700 border-amber-200",
  desktop: "bg-sky-50 text-sky-700 border-sky-200",
};

const EVENT_LABELS = {
  login: "Signed in",
  session_start: "Opened app (saved login)",
  logout: "Signed out",
  page_view: "Viewed page",
  page_leave: "Left page",
  signup: "Created account",
};

function relativeTime(iso) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} h ago`;
  const d = Math.round(hr / 24);
  if (d < 30) return `${d} d ago`;
  return formatDateTimeOrDash(iso);
}

function formatSeconds(total) {
  const s = Number(total) || 0;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function shortPath(path) {
  if (!path) return "—";
  return path.length > 48 ? `${path.slice(0, 46)}…` : path;
}

function userLabel(u) {
  return u.full_name || u.phone || u.email || "Unknown user";
}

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

function Kpi({ label, value, sub, tone = "text-slate-900" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`text-xl font-bold leading-tight ${tone}`}>{value}</p>
      {sub ? <p className="text-[10px] text-slate-500">{sub}</p> : null}
    </div>
  );
}

function UserDetail({ user, days }) {
  const { data: timeline = [], isLoading, isError } = useGetAdminUserActivityTimelineQuery({
    userId: user.user_id,
    days,
  });

  return (
    <div className="border-t border-slate-100 bg-slate-50/60 px-4 py-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Most visited pages</p>
          {(user.top_pages ?? []).length === 0 ? (
            <p className="text-xs text-slate-500">No page views yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {user.top_pages.map((p) => (
                <li key={p.path} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{shortPath(p.path)}</span>
                  <span className="shrink-0 text-slate-500">{p.views}×</span>
                  <span className="w-12 shrink-0 text-right text-slate-500">{formatSeconds(p.seconds)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Recent activity</p>
          {isLoading ? (
            <div className="flex justify-center py-4">
              <Loader size="sm" label="Loading…" />
            </div>
          ) : isError ? (
            <p className="text-xs text-rose-600">Could not load activity.</p>
          ) : timeline.length === 0 ? (
            <p className="text-xs text-slate-500">No events in this period.</p>
          ) : (
            <ol className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {timeline.slice(0, 40).map((e) => (
                <li key={e.id} className="flex items-start gap-2 text-xs">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-800">
                      {EVENT_LABELS[e.event_type] ?? e.event_type}
                      {e.event_type === "page_view" ? `: ${shortPath(e.path)}` : ""}
                      {e.event_type === "page_leave" && e.dwell_seconds != null
                        ? `: ${shortPath(e.path)} (${formatSeconds(e.dwell_seconds)})`
                        : ""}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {formatDateTimeOrDash(e.created_at)} · {e.device_type ?? "?"} · {e.os ?? "?"} · {e.browser ?? "?"}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminUserActivityPage() {
  const [days, setDays] = useState(7);
  const [device, setDevice] = useState("");
  const [search, setSearch] = useState("");
  const [includeAdmin, setIncludeAdmin] = useState(false);
  const [openId, setOpenId] = useState(null);

  const { data, isLoading, isFetching, isError, error } = useGetAdminUserActivityQuery({ days, device, includeAdmin });
  const overview = data?.overview ?? {};
  const users = useMemo(() => data?.users ?? [], [data]);
  const topPages = data?.topPages ?? [];

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) =>
      [u.full_name, u.phone, u.email, u.branch].filter(Boolean).some((t) => t.toLowerCase().includes(q)),
    );
  }, [users, search]);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4 sm:px-5">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">User activity</h1>
        <p className="text-xs text-slate-500">
          Page visits with approximate time spent, sign-ins and device type per student.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {RANGE_OPTIONS.map((o) => (
          <Chip key={o.value} on={days === o.value} onClick={() => setDays(o.value)}>
            {o.label}
          </Chip>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {DEVICE_OPTIONS.map((o) => (
          <Chip key={o.value} on={device === o.value} onClick={() => setDevice(o.value)}>
            {o.label}
          </Chip>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" checked={includeAdmin} onChange={(e) => setIncludeAdmin(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
          Include admin pages
        </label>
      </div>

      {isError ? (
        <Banner variant="error">{error?.message || "Could not load user activity."}</Banner>
      ) : isLoading ? (
        <div className="flex justify-center py-10">
          <Loader label="Loading activity…" />
        </div>
      ) : (
        <>
          <div className={`grid grid-cols-2 gap-2 sm:grid-cols-5 ${isFetching ? "opacity-60" : ""}`}>
            <Kpi label="Active users" value={overview.active_users ?? 0} sub={`${overview.active_today ?? 0} today`} tone="text-blue-700" />
            <Kpi label="Sign-ins" value={overview.logins ?? 0} sub={`${overview.logins_today ?? 0} today`} tone="text-emerald-700" />
            <Kpi label="New users" value={overview.new_users ?? 0} sub="joined in period" tone="text-violet-700" />
            <Kpi label="Page views" value={overview.page_views ?? 0} sub="all users" />
            <Kpi label="Avg time / page" value={formatSeconds(overview.avg_page_seconds)} sub="per visit" tone="text-amber-700" />
          </div>

          {topPages.length > 0 ? (
            <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Most visited pages (all users)</p>
              <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {topPages.map((p, i) => (
                  <li key={p.path} className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-xs">
                    <span className="w-4 shrink-0 text-right font-semibold text-slate-400">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800" title={p.path}>
                      {shortPath(p.path)}
                    </span>
                    <span className="shrink-0 text-slate-500">{p.views} views</span>
                    <span className="shrink-0 text-slate-400">· {p.users} users</span>
                    <span className="w-12 shrink-0 text-right text-slate-500">{formatSeconds(p.seconds)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="sticky top-0 z-10 -mx-3 border-b border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, phone, email or branch…"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 sm:w-80"
            />
          </div>

          {filteredUsers.length === 0 ? (
            <div className={`${EMPTY_STATE} text-sm`}>
              {users.length === 0
                ? "No activity recorded in this period yet. Visits are tracked from the moment a student uses the app."
                : "No users match your search."}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredUsers.map((u) => {
                const isOpen = openId === u.user_id;
                const avgPerView = u.page_views > 0 ? u.total_seconds / u.page_views : 0;
                return (
                  <section key={u.user_id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                    <button
                      type="button"
                      onClick={() => setOpenId(isOpen ? null : u.user_id)}
                      className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50"
                    >
                      <span className={`mt-0.5 text-slate-400 transition-transform ${isOpen ? "rotate-90" : ""}`}>▶</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{userLabel(u)}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {[u.phone, u.branch, u.semester ? `Sem ${u.semester}` : null, u.is_admin ? "Admin" : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${DEVICE_TONE[u.device_type] ?? "border-slate-200 bg-slate-50 text-slate-600"}`}>
                            {u.device_type ?? "unknown"} · {u.os ?? "?"} · {u.browser ?? "?"}
                          </span>
                          <span><b className="text-slate-900">{u.logins}</b> sign-ins</span>
                          <span><b className="text-slate-900">{u.page_views}</b> views</span>
                          <span><b className="text-slate-900">{u.active_days}</b> active days</span>
                          <span>avg <b className="text-slate-900">{formatSeconds(Math.round(avgPerView))}</b>/page</span>
                        </div>
                        <p className="mt-1 truncate text-[10px] text-slate-500">
                          Last seen {relativeTime(u.last_seen_at)} · {shortPath(u.last_path)} · first seen {relativeTime(u.first_seen_at)}
                        </p>
                      </div>
                    </button>
                    {isOpen ? <UserDetail user={u} days={days} /> : null}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
