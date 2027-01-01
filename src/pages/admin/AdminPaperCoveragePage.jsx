import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import { supabase } from "../../utils/supabase";

/**
 * Paper coverage: for each scheme -> branch -> semester -> subject, which of the
 * expected exams (JAN-2023 ... JUL-2026) are parsed, only available in the corpus,
 * or missing. Data comes from the paper_subject_coverage view + paper_corpus table.
 */

const EXAMS = ["JAN-2023", "JUL-2023", "JAN-2024", "JUL-2024", "JAN-2025", "JUL-2025", "JAN-2026", "JUL-2026"];
const MONTH = { JAN: "Jan", JUL: "Jul" };

const STATUS = {
  parsed: { label: "Parsed", dot: "bg-emerald-500", chip: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  corpus: { label: "Available", dot: "bg-amber-400", chip: "border-amber-200 bg-amber-50 text-amber-800" },
  pending: { label: "Processing", dot: "bg-sky-500 animate-pulse", chip: "border-sky-200 bg-sky-50 text-sky-800" },
  failed: { label: "Failed", dot: "bg-orange-500", chip: "border-orange-200 bg-orange-50 text-orange-800" },
  missing: { label: "Missing", dot: "bg-rose-500", chip: "border-rose-200 bg-rose-50 text-rose-700" },
  none: { label: "Not held", dot: "bg-slate-200", chip: "border-slate-200 bg-slate-50 text-slate-400" },
  after: { label: "Not examined", dot: "bg-slate-100", chip: "border-dashed border-slate-200 bg-white text-slate-300" },
};

// Last 4 years = the coverage window. A paper is only "missing" inside a subject's
// active range: from its first exam (scheme start + semester) to its last exam
// (latest exam seen for it; still-active subjects are expected through JUL-2026).
const STILL_ACTIVE_FROM = 6; // JAN-2026 (index in EXAMS)

const BRANCH_ORDER = [
  "COMMON", "CSE", "ISE", "AI & ML", "AI & DS", "DS", "EC", "EEE", "MECH", "CIVIL", "TE",
  "EIE", "RAI", "BT", "CHEM", "TXT", "__other__",
];
const BRANCH_LABELS = { COMMON: "Common (1st year)", __other__: "Other / unmapped" };

// First exam of a subject = scheme start year + ceil(semester/2); odd semesters sit in
// the JAN exam of that year, even semesters in JUL. Exams before JAN-2023 are outside
// the window, so a subject is only "applicable" once its first exam falls inside it.
function firstApplicableIdx(schemeYear, semester, corpusFirst) {
  const year = schemeYear + Math.ceil(semester / 2);
  const month = semester % 2 === 1 ? "JAN" : "JUL";
  const rule = (year - 2023) * 2 + (month === "JUL" ? 1 : 0);
  if (rule >= 0) return corpusFirst == null ? rule : Math.min(rule, corpusFirst);
  return corpusFirst == null ? EXAMS.length : Math.min(corpusFirst, EXAMS.length);
}

function examLabel(e) {
  const [m, y] = e.split("-");
  return `${MONTH[m]} ${y}`;
}

function coverageOf(row) {
  const corpus = new Set(row.corpus_exams ?? []);
  const parsed = new Set(row.parsed_exams ?? []);
  const processing = new Set(row.processing_exams ?? []);
  const failed = new Set(row.failed_exams ?? []);
  const exams = {};
  for (const e of EXAMS) {
    if (parsed.has(e)) exams[e] = "parsed";
    else if (processing.has(e)) exams[e] = "pending";
    else if (corpus.has(e)) exams[e] = "corpus";
    else if (failed.has(e)) exams[e] = "failed";
    else exams[e] = "missing";
  }
  return { exams, corpus, parsed, processing, failed };
}

function windowOf(row) {
  const seen = [
    ...(row.corpus_exams ?? []),
    ...(row.parsed_exams ?? []),
    ...(row.processing_exams ?? []),
    ...(row.failed_exams ?? []),
  ]
    .map((e) => EXAMS.indexOf(e))
    .filter((i) => i >= 0);
  const lastSeen = seen.length ? Math.max(...seen) : null;
  const start = firstApplicableIdx(row.scheme_year, row.semester, seen.length ? Math.min(...seen) : null);
  if (start >= EXAMS.length) return { start: EXAMS.length, end: EXAMS.length };
  const end = lastSeen == null ? start - 1 : lastSeen >= STILL_ACTIVE_FROM ? EXAMS.length - 1 : lastSeen;
  return { start, end: Math.max(end, start - 1) };
}

function hasMissingInWindow(r) {
  const { exams } = coverageOf(r);
  const win = windowOf(r);
  for (let i = win.start; i <= win.end; i += 1) {
    if (exams[EXAMS[i]] === "missing" || exams[EXAMS[i]] === "failed") return true;
  }
  return false;
}

function ProgressBar({ pct, className = "" }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-rose-100 ${className}`}>
      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

function Legend({ className = "" }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 ${className}`}>
      {["parsed", "corpus", "pending", "failed", "missing"].map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${STATUS[s].dot}`} /> {STATUS[s].label}
        </span>
      ))}
    </div>
  );
}

// Only exams from the subject's first exam (never earlier than its scheme's first
// exam) up to the last exam it was held in are shown; older exams are not rendered.
function ExamChips({ exams, win, variantPapers = 0 }) {
  const start = win?.start ?? 0;
  const end = win ? win.end : EXAMS.length - 1;
  if (win && win.end < win.start) {
    return (
      <p className="text-[11px] italic text-slate-400">
        {variantPapers > 0
          ? "Makeup / supplementary papers only (no regular exam paper in window)"
          : "Not examined in the last 4 years"}
      </p>
    );
  }
  const cells = EXAMS.map((e, i) => ({ e, i })).filter(({ i }) => i >= start && i <= end);
  if (!cells.length) return <p className="text-[11px] italic text-slate-400">Not examined in the last 4 years</p>;
  return (
    <div className="flex flex-wrap gap-1">
      {cells.map(({ e }) => {
        const s = STATUS[exams[e]] ?? STATUS.missing;
        return (
          <span
            key={e}
            title={`${examLabel(e)}: ${s.label}`}
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${s.chip}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
            {examLabel(e)}
          </span>
        );
      })}
    </div>
  );
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
        active ? "border-blue-600 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
      }`}
    >
      <span className={`grid h-3.5 w-3.5 place-items-center rounded border text-[9px] leading-none ${active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-transparent"}`}>
        ✓
      </span>
      {children}
    </button>
  );
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
        active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

function Stat({ label, value, tone = "text-slate-900", sub }) {
  return (
    <div className="min-w-0">
      <p className={`text-base font-bold leading-tight sm:text-lg ${tone}`}>{value}</p>
      <p className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">{label}</p>
      {sub && <p className="hidden truncate text-[10px] text-slate-400 sm:block">{sub}</p>}
    </div>
  );
}

export default function AdminPaperCoveragePage() {
  const [rows, setRows] = useState(null);
  const [branches, setBranches] = useState({});
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [scheme, setScheme] = useState(null);
  const [query, setQuery] = useState("");
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [showInactive, setShowInactive] = useState(false);
  const [branchFilter, setBranchFilter] = useState("ALL");
  const [open, setOpen] = useState({});

  const aliveRef = useRef(true);
  const realtimeTimerRef = useRef(null);
  const [realtimeLive, setRealtimeLive] = useState(false);

  const fetchAllCoverageRows = useCallback(async () => {
    const pageSize = 1000;
    const all = [];
    let from = 0;
    while (true) {
      const { data, error: pageErr } = await supabase
        .from("paper_subject_coverage")
        .select("*")
        .order("scheme_year", { ascending: false })
        .order("code", { ascending: true })
        .order("semester", { ascending: true })
        .range(from, from + pageSize - 1);
      if (pageErr) return { data: null, error: pageErr };
      const batch = data ?? [];
      all.push(...batch);
      if (batch.length < pageSize) break;
      from += pageSize;
    }
    return { data: all, error: null };
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    const [cov, br] = await Promise.all([
      fetchAllCoverageRows(),
      supabase.from("branch").select("code,name").limit(200),
    ]);
    if (!aliveRef.current) return;
    setRefreshing(false);
    if (cov.error) {
      setError(cov.error.message);
      setRows((r) => r ?? []);
      return;
    }
    setError("");
    const map = {};
    for (const b of br.data ?? []) map[b.code] = b.name;
    setBranches(map);
    setRows(cov.data ?? []);
    setUpdatedAt(new Date());
  }, [fetchAllCoverageRows]);

  // Auto-update whenever a new paper is inserted or changes processing_status
  // via Supabase Realtime, plus tab-focus refresh and a 30s fallback poll.
  useEffect(() => {
    aliveRef.current = true;
    const first = setTimeout(load, 0);
    const poll = setInterval(load, 30_000);

    const scheduleReload = () => {
      if (!aliveRef.current) return;
      clearTimeout(realtimeTimerRef.current);
      realtimeTimerRef.current = setTimeout(() => {
        if (aliveRef.current) load();
      }, 1200);
    };

    const channel = supabase
      .channel("paper-coverage-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "question_paper" },
        scheduleReload,
      )
      .subscribe((status) => {
        if (aliveRef.current) setRealtimeLive(status === "SUBSCRIBED");
      });

    const onVisible = () => {
      if (document.visibilityState === "visible" && aliveRef.current) load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      aliveRef.current = false;
      clearTimeout(first);
      clearInterval(poll);
      clearTimeout(realtimeTimerRef.current);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [load]);

  // Scheme overview across all schemes (2022, 2025, ...): papers covered vs expected
  const overview = useMemo(() => {
    const byScheme = new Map();
    const seen = new Set();
    for (const r of rows ?? []) {
      const k = `${r.scheme_year}|${r.code}|${r.semester}`;
      if (seen.has(k)) continue;
      const win = windowOf(r);
      if (win.start >= EXAMS.length || win.end < win.start) continue;
      seen.add(k);
      const o = byScheme.get(r.scheme_year) ?? { year: r.scheme_year, subjects: 0, full: 0, applicable: 0, parsed: 0, corpusOnly: 0, missing: 0, parsedPapers: 0, corpusPapers: 0 };
      o.subjects += 1;
      o.parsedPapers += r.app_papers ?? 0;
      o.corpusPapers += r.corpus_papers ?? 0;
      const { exams } = coverageOf(r);
      let hasMissing = false;
      for (let i = win.start; i <= win.end; i += 1) {
        const st = exams[EXAMS[i]];
        o.applicable += 1;
        if (st === "parsed") o.parsed += 1;
        else if (st === "corpus" || st === "pending") o.corpusOnly += 1;
        else { o.missing += 1; hasMissing = true; }
      }
      if (!hasMissing) o.full += 1;
      byScheme.set(r.scheme_year, o);
    }
    return [...byScheme.values()]
      .sort((a, b) => b.year - a.year)
      .map((o) => ({ ...o, pct: o.applicable ? Math.round(((o.parsed + o.corpusOnly) / o.applicable) * 100) : 0 }));
  }, [rows]);

  const activeScheme = scheme ?? overview[0]?.year ?? null;
  const stats = overview.find((o) => o.year === activeScheme) ?? null;

  // Group rows into branch -> semester -> subjects for the active scheme
  const grouped = useMemo(() => {
    const out = {};
    const q = query.trim().toLowerCase();
    for (const r of rows ?? []) {
      if (r.scheme_year !== activeScheme) continue;
      if (q && !`${r.code} ${r.title}`.toLowerCase().includes(q)) continue;

      let codes = r.branch_codes?.length ? r.branch_codes : r.db_branch_codes?.length ? r.db_branch_codes : [];
      if (!codes.length) codes = ["__other__"];
      for (const c of codes) {
        if (branchFilter !== "ALL" && c !== branchFilter) continue;
        const b = (out[c] ??= { semesters: {} });
        (b.semesters[r.semester] ??= []).push(r);
      }
    }
    for (const [bCode, b] of Object.entries(out)) {
      for (const sem of Object.keys(b.semesters)) {
        if (onlyMissing) b.semesters[sem] = b.semesters[sem].filter((r) => hasMissingInWindow(r));
        const list = b.semesters[sem]
          .filter((r) => showInactive || windowOf(r).start < EXAMS.length)
          .sort((a, z) => a.code.localeCompare(z.code));
        if (list.length) b.semesters[sem] = { list };
        else delete b.semesters[sem];
      }
      if (!Object.keys(b.semesters).length) delete out[bCode];
    }
    return out;
  }, [rows, activeScheme, query, onlyMissing, branchFilter, showInactive]);

  const branchKeys = useMemo(() => {
    return Object.keys(grouped).sort((a, b) => {
      const ia = BRANCH_ORDER.indexOf(a), ib = BRANCH_ORDER.indexOf(b);
      return (ia < 0 ? 50 : ia) - (ib < 0 ? 50 : ib) || a.localeCompare(b);
    });
  }, [grouped]);

  // Branch accordion: collapsed by default; an active search opens everything
  // that matches so results are visible right away.
  const isOpen = (k) => (query.trim() ? true : open[k] ?? false);
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !isOpen(k) }));
  const branchName = (c) => BRANCH_LABELS[c] ?? branches[c] ?? c;

  if (rows === null) return <Loader size="lg" centered label="Loading paper coverage…" />;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-3 pb-10 pt-3 sm:gap-4 sm:px-5 sm:pt-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base font-semibold text-slate-900 sm:text-lg">Paper coverage</h1>
          <p className="flex items-center gap-1.5 truncate text-[11px] text-slate-500 sm:text-xs">
            <span
              className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${realtimeLive ? "bg-emerald-500" : "bg-slate-300"}`}
              title={realtimeLive ? "Live updates connected" : "Polling every 30s"}
            />
            {updatedAt
              ? `${realtimeLive ? "Live" : "Auto"} · updated ${updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
              : "Loading latest numbers…"}
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={refreshing}
          aria-label="Refresh"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-300 disabled:opacity-60"
        >
          <span className={refreshing ? "inline-block animate-spin" : ""}>↻</span>
          <span className="hidden sm:inline">{refreshing ? "Updating" : "Refresh"}</span>
        </button>
      </div>

      {error && <Banner variant="error">{error}</Banner>}

      {/* Scheme selector */}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(overview.length, 1)}, minmax(0, 1fr))` }}>
        {overview.map((o) => {
          const on = o.year === activeScheme;
          return (
            <button
              key={o.year}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setScheme(o.year)}
              className={`flex flex-col gap-1 rounded-xl border px-3 py-2 text-left transition-colors ${
                on ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              <span className="text-xs font-semibold sm:text-sm">{o.year} Scheme</span>
              <span className="text-lg font-bold leading-none sm:text-xl">{o.pct}%</span>
              <span className={`text-[10px] ${on ? "text-blue-100" : "text-slate-500"}`}>{o.subjects} subjects</span>
              <div className={`h-1 overflow-hidden rounded-full ${on ? "bg-blue-400/40" : "bg-rose-100"}`}>
                <div className={`h-full rounded-full ${on ? "bg-white" : "bg-emerald-500"}`} style={{ width: `${o.pct}%` }} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Active-scheme summary */}
      {stats && (
        <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">{activeScheme} scheme coverage</p>
            <p className="text-[10px] text-slate-500 sm:text-[11px]">
              Last 4 years · {examLabel(EXAMS[0])} – {examLabel(EXAMS[EXAMS.length - 1])}
            </p>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-5">
            <Stat label="Exams covered" value={`${stats.pct}%`} tone="text-blue-700" sub={`${stats.applicable - stats.missing}/${stats.applicable} exams`} />
            <Stat label="Parsed" value={stats.parsed} tone="text-emerald-700" sub={`${stats.parsedPapers} papers in app`} />
            <Stat label="Available" value={stats.corpusOnly} tone="text-amber-700" sub={`${stats.corpusPapers} PDFs on hand`} />
            <Stat label="Missing" value={stats.missing} tone="text-rose-700" sub="papers to find" />
            <div className="hidden sm:block">
              <Stat label="Subjects" value={stats.subjects} sub={`${stats.full} fully covered`} />
            </div>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {stats.subjects} subjects · {stats.full} fully covered · {stats.parsedPapers} papers in app · {stats.corpusPapers} PDFs on hand
          </p>
          <ProgressBar pct={stats.pct} className="mt-2" />
          <Legend className="mt-2" />
          <p className="mt-2 text-[11px] leading-snug text-slate-400">
            Each exam = one subject × Jan/Jul session. Exams before a subject's scheme started are not counted.
          </p>
        </section>
      )}

      {/* Filters */}
      <div className="sticky top-0 z-10 -mx-3 flex flex-col gap-2 border-b border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">⌕</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code or subject"
              className="h-9 w-full rounded-full border border-slate-200 bg-white pl-8 pr-8 text-sm outline-none focus:border-blue-500"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                ✕
              </button>
            )}
          </div>
          <div className="flex shrink-0 gap-1.5 overflow-x-auto">
            <Toggle active={onlyMissing} onClick={() => setOnlyMissing((v) => !v)}>
              Missing<span className="hidden sm:inline"> only</span>
            </Toggle>
            <Toggle active={showInactive} onClick={() => setShowInactive((v) => !v)}>
              <span className="hidden sm:inline">Show </span>inactive
            </Toggle>
          </div>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          <Chip active={branchFilter === "ALL"} onClick={() => setBranchFilter("ALL")}>All branches</Chip>
          {branchKeys.map((c) => (
            <Chip key={c} active={branchFilter === c} onClick={() => setBranchFilter(c)}>
              {branchName(c)}
            </Chip>
          ))}
        </div>
      </div>

      {branchKeys.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Nothing matches these filters.
        </div>
      )}

      {/* Branch -> semester -> subject */}
      {branchKeys.map((code) => {
        const semesters = grouped[code].semesters;
        let bMissing = 0, bApplicable = 0, bParsed = 0, bSubjects = 0;
        for (const { list } of Object.values(semesters)) {
          bSubjects += list.length;
          for (const r of list) {
            const { exams } = coverageOf(r);
            const win = windowOf(r);
            for (let i = win.start; i <= win.end; i += 1) {
              const e = EXAMS[i];
              bApplicable += 1;
              if (exams[e] === "missing") bMissing += 1;
              if (exams[e] === "parsed") bParsed += 1;
            }
          }
        }
        const bPct = bApplicable ? Math.round(((bApplicable - bMissing) / bApplicable) * 100) : 0;
        const expanded = isOpen(code);
        return (
          <section key={code} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button
              type="button"
              onClick={() => toggle(code)}
              aria-expanded={expanded}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 sm:px-4"
            >
              <span className={`text-[10px] text-slate-400 transition-transform ${expanded ? "rotate-90" : ""}`}>▶</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{branchName(code)}</p>
                <p className="text-[11px] text-slate-500">
                  {bSubjects} subjects · {bParsed} parsed
                  {bMissing > 0 && <span className="font-medium text-rose-600"> · {bMissing} missing</span>}
                </p>
                <ProgressBar pct={bPct} className="mt-1.5 sm:hidden" />
              </div>
              <div className="hidden w-24 shrink-0 sm:block">
                <p className="text-right text-xs font-semibold text-slate-700">{bPct}%</p>
                <ProgressBar pct={bPct} className="mt-1" />
              </div>
              <span className="w-10 shrink-0 text-right text-xs font-semibold text-slate-700 sm:hidden">{bPct}%</span>
            </button>

            {expanded && (
              <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/50 px-2.5 pb-3 pt-2.5 sm:gap-4 sm:px-4 sm:pb-4">
                {Object.entries(semesters)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([sem, { list }]) => (
                    <div key={sem}>
                      <p className="mb-1.5 inline-flex items-center rounded-full bg-slate-200/70 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                        Semester {sem} · {list.length}
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {list.map((r) => {
                          const { exams } = coverageOf(r);
                          const win = windowOf(r);
                          const hasRegularWindow = win.start < EXAMS.length && win.end >= win.start;
                          const miss = hasRegularWindow
                            ? EXAMS.filter((e, i) => i >= win.start && i <= win.end && (exams[e] === "missing" || exams[e] === "failed")).length
                            : 0;
                          return (
                            <div key={`${r.code}-${r.semester}`} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                              <div className="flex items-start gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-xs font-semibold text-slate-900">{r.code}</span>
                                    {r.in_db && <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">In app</span>}
                                    {r.variant_papers > 0 && (
                                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600" title="Makeup / supplementary papers">
                                        +{r.variant_papers} makeup/supp
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-700">{r.title || r.subject_full_name || "—"}</p>
                                </div>
                                {hasRegularWindow ? (
                                  <span
                                    className={`shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                      miss === 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                                    }`}
                                  >
                                    {miss === 0 ? "Complete" : `${miss} missing`}
                                  </span>
                                ) : r.variant_papers > 0 ? (
                                  <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                    Makeup/supp only
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-1.5">
                                <ExamChips exams={exams} win={win} variantPapers={r.variant_papers} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
