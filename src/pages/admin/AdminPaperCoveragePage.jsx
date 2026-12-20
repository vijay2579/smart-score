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
  missing: { label: "Missing", dot: "bg-rose-500", chip: "border-rose-200 bg-rose-50 text-rose-700" },
  pending: { label: "Processing", dot: "bg-sky-400", chip: "border-sky-200 bg-sky-50 text-sky-800" },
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
  const exams = {};
  for (const e of EXAMS) {
    exams[e] = parsed.has(e) ? "parsed" : corpus.has(e) ? "corpus" : row.pending_papers > 0 ? "missing" : "missing";
  }
  return { exams, corpus, parsed };
}

function Pill({ active, onClick, children, tone = "slate" }) {
  const on = active
    ? "border-blue-600 bg-blue-600 text-white"
    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on} ${tone}`}
    >
      {children}
    </button>
  );
}

function windowOf(row) {
  const seen = [...(row.corpus_exams ?? []), ...(row.parsed_exams ?? [])]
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
  for (let i = win.start; i <= win.end; i += 1) if (exams[EXAMS[i]] === "missing") return true;
  return false;
}

// Only exams from the subject's first exam (never earlier than its scheme's first
// exam) up to the last exam it was held in are shown; older cells are not rendered.
function ExamCells({ exams, win, dense }) {
  const start = win?.start ?? 0;
  const end = win ? Math.max(win.end, win.start) : EXAMS.length - 1;
  const cells = EXAMS.map((e, i) => ({ e, i })).filter(({ i }) => i >= start && i <= end);
  return (
    <div
      className={`grid gap-1 ${dense ? "" : "sm:gap-1.5"}`}
      style={{ gridTemplateColumns: `repeat(${Math.max(cells.length, 1)}, minmax(0, 1fr))` }}
    >
      {cells.map(({ e }) => {
        const st = exams[e];
        const s = STATUS[st];
        return (
          <div key={e} title={`${examLabel(e)}: ${s.label}`} className={`flex flex-col items-center rounded-md border px-1 py-1 ${s.chip}`}>
            <span className="text-[9px] font-semibold uppercase leading-none tracking-wide opacity-80">
              {examLabel(e).split(" ")[0]}
            </span>
            <span className="text-[10px] font-semibold leading-tight">{examLabel(e).split(" ")[1].slice(2)}</span>
            <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${s.dot}`} />
          </div>
        );
      })}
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
  const load = useCallback(async () => {
    setRefreshing(true);
    const [cov, br] = await Promise.all([
      supabase.from("paper_subject_coverage").select("*").limit(2000),
      supabase.from("branch").select("code,name").limit(100),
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
  }, []);

  // Live numbers: reload on open and every 60s, so imports and reprocessed
  // papers show up without a manual page refresh.
  useEffect(() => {
    aliveRef.current = true;
    const first = setTimeout(load, 0);
    const t = setInterval(load, 60_000);
    return () => {
      aliveRef.current = false;
      clearTimeout(first);
      clearInterval(t);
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
      const o = byScheme.get(r.scheme_year) ?? { year: r.scheme_year, subjects: 0, full: 0, applicable: 0, parsed: 0, corpusOnly: 0, missing: 0 };
      o.subjects += 1;
      o.parsedPapers = (o.parsedPapers ?? 0) + (r.app_papers ?? 0);
      o.corpusPapers = (o.corpusPapers ?? 0) + (r.corpus_papers ?? 0);
      const { exams } = coverageOf(r);
      let hasMissing = false;
      for (let i = win.start; i <= win.end; i += 1) {
        const st = exams[EXAMS[i]];
        o.applicable += 1;
        if (st === "parsed") o.parsed += 1;
        else if (st === "corpus") o.corpusOnly += 1;
        else { o.missing += 1; hasMissing = true; }
      }
      if (!hasMissing) o.full += 1;
      byScheme.set(r.scheme_year, o);
    }
    return [...byScheme.values()]
      .sort((a, b) => b.year - a.year)
      .map((o) => ({ ...o, pct: o.applicable ? Math.round(((o.parsed + o.corpusOnly) / o.applicable) * 100) : 0 }));
  }, [rows]);

  const schemes = useMemo(() => {
    const counts = new Map();
    for (const r of rows ?? []) {
      const k = `${r.scheme_year}|${r.code}|${r.semester}`;
      if (!counts.has(r.scheme_year)) counts.set(r.scheme_year, new Set());
      counts.get(r.scheme_year).add(k);
    }
    // Same count as the overview cards: subjects examined within the last 4 years
    const applicable = new Map(overview.map((o) => [o.year, o.subjects]));
    return [...counts.keys()].sort().map((year) => ({ year, count: applicable.get(year) ?? counts.get(year).size }));
  }, [rows, overview]);

  const activeScheme = scheme ?? schemes[0]?.year ?? null;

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
    for (const b of Object.values(out)) {
      for (const sem of Object.keys(b.semesters)) {
        if (onlyMissing) b.semesters[sem] = b.semesters[sem].filter((r) => hasMissingInWindow(r));
        const list = b.semesters[sem]
          .filter((r) => showInactive || windowOf(r).start < EXAMS.length)
          .sort((a, z) => a.code.localeCompare(z.code));
        if (list.length) b.semesters[sem] = { list };
        else delete b.semesters[sem];
      }
      if (!Object.keys(b.semesters).length) delete out[b.code];
    }
    return out;
  }, [rows, activeScheme, query, onlyMissing, branchFilter, showInactive]);

  const stats = useMemo(() => {
    let subjects = 0, parsed = 0, corpusOnly = 0, missing = 0, applicable = 0, full = 0, parsedPapers = 0, corpusPapers = 0;
    const seen = new Set();
    for (const r of rows ?? []) {
      if (r.scheme_year !== activeScheme) continue;
      const k = `${r.code}|${r.semester}`;
      if (seen.has(k)) continue;
      const win = windowOf(r);
      if (win.start >= EXAMS.length || win.end < win.start) continue;
      seen.add(k);
      subjects += 1;
      parsedPapers += (r.app_papers ?? 0);
      corpusPapers += r.corpus_papers ?? 0;
      const { exams } = coverageOf(r);
      let hasMissing = false;
      for (let i = win.start; i <= win.end; i += 1) {
        const st = exams[EXAMS[i]];
        applicable += 1;
        if (st === "parsed") parsed += 1;
        else if (st === "corpus") corpusOnly += 1;
        else { missing += 1; hasMissing = true; }
      }
      if (!hasMissing) full += 1;
    }
    const pct = applicable ? Math.round(((parsed + corpusOnly) / applicable) * 100) : 0;
    return { subjects, parsed, corpusOnly, missing, applicable, full, pct, parsedPapers, corpusPapers };
  }, [rows, activeScheme]);

  const branchKeys = useMemo(() => {
    const keys = new Set(Object.keys(grouped));
    return [...keys].sort((a, b) => {
      const ia = BRANCH_ORDER.indexOf(a), ib = BRANCH_ORDER.indexOf(b);
      return (ia < 0 ? 50 : ia) - (ib < 0 ? 50 : ib) || a.localeCompare(b);
    });
  }, [grouped]);

  const isOpen = (k) => open[k] ?? true;
  const toggle = (k) => setOpen((o) => ({ ...o, [k]: !isOpen(k) }));

  if (rows === null) return <Loader label="Loading paper coverage" />;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-3 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Paper coverage</h1>
          <p className="text-xs text-slate-500">
            Which previous exam papers exist, which are ready in the app, and which are still missing — per scheme, branch, semester and subject.
            Each "exam" is one subject × exam session (Jan/Jul); the paper and PDF counts are real files.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <button
            type="button"
            onClick={load}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 disabled:opacity-60"
          >
            <span className={refreshing ? "inline-block animate-spin" : ""}>↻</span> {refreshing ? "Updating" : "Refresh"}
          </button>
          {updatedAt && (
            <span className="text-[10px] text-slate-500">
              Updated {updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · auto every 60s
            </span>
          )}
        </div>
      </div>

      {error && <Banner variant="error">{error}</Banner>}

      {/* Scheme overview: papers covered per scheme */}
      {overview.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">Papers covered by scheme</p>
            <p className="text-[11px] text-slate-500">
              Percentages count only the last 4 years ({examLabel(EXAMS[0])} – {examLabel(EXAMS[EXAMS.length - 1])}). Exams before a subject's first exam or before its scheme started are not shown.
            </p>
          </div>
          <div className="grid gap-0 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {overview.map((o) => (
              <button
                key={o.year}
                type="button"
                onClick={() => setScheme(o.year)}
                className={`flex flex-col gap-2 px-4 py-3 text-left hover:bg-slate-50 ${o.year === activeScheme ? "bg-blue-50/50" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">{o.year}</span>
                    Scheme
                  </span>
                  <span className="text-lg font-bold text-blue-700">{o.pct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-rose-100">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${o.pct}%` }} />
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{o.parsed + o.corpusOnly}</p>
                    <p className="text-[10px] text-slate-500">of {o.applicable} papers</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-emerald-700">{o.parsed}</p>
                    <p className="text-[10px] text-slate-500">parsed</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-amber-700">{o.corpusOnly}</p>
                    <p className="text-[10px] text-slate-500">available</p>
                  </div>
                  <div>
                    <p className="text-sm font-bold text-rose-700">{o.missing}</p>
                    <p className="text-[10px] text-slate-500">missing</p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {o.subjects} subjects · {o.full} fully covered · {o.parsedPapers ?? 0} papers in app · {o.corpusPapers ?? 0} PDFs on hand
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Scheme tabs */}
      <div className="flex flex-wrap gap-2">
        {schemes.map((s) => (
          <button
            key={s.year}
            type="button"
            role="radio"
            aria-checked={s.year === activeScheme}
            onClick={() => setScheme(s.year)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
              s.year === activeScheme ? "border-blue-600 bg-blue-600 text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {s.year} Scheme
            <span className={`rounded-full px-1.5 text-[11px] font-semibold ${s.year === activeScheme ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{s.count}</span>
          </button>
        ))}
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          { label: "Coverage (4 yrs)", value: `${stats.pct}%`, sub: `${stats.applicable - stats.missing}/${stats.applicable} exams`, tone: "text-blue-700" },
          { label: "Subjects", value: stats.subjects, sub: `${stats.full} fully covered`, tone: "text-slate-900" },
          { label: "Parsed exams", value: stats.parsed, sub: `${stats.parsedPapers} papers in app`, tone: "text-emerald-700" },
          { label: "Available", value: stats.corpusOnly, sub: `${stats.corpusPapers} PDFs on hand`, tone: "text-amber-700" },
          { label: "Missing", value: stats.missing, sub: "papers to find", tone: "text-rose-700" },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</p>
            <p className={`text-xl font-bold leading-tight ${k.tone}`}>{k.value}</p>
            <p className="text-[10px] text-slate-500">{k.sub}</p>
          </div>
        ))}
      </div>

      {/* Controls */}
      <div className="sticky top-0 z-10 -mx-3 flex flex-col gap-2 border-b border-slate-200 bg-slate-50/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code or subject name"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500 sm:w-64"
          />
          <Pill active={onlyMissing} onClick={() => setOnlyMissing((v) => !v)}>
            Only subjects with missing papers
          </Pill>
          <Pill active={showInactive} onClick={() => setShowInactive((v) => !v)}>
            Show subjects not examined in last 4 years
          </Pill>
          <div className="ml-auto flex items-center gap-2 text-[10px] text-slate-600">
            {["parsed", "corpus", "missing"].map((s) => (
              <span key={s} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${STATUS[s].dot}`} /> {STATUS[s].label}
              </span>
            ))}
          </div>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          <Pill active={branchFilter === "ALL"} onClick={() => setBranchFilter("ALL")}>All branches</Pill>
          {branchKeys.map((c) => (
            <Pill key={c} active={branchFilter === c} onClick={() => setBranchFilter(c)}>
              {BRANCH_LABELS[c] ?? branches[c] ?? c}
            </Pill>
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
        let bMissing = 0, bApplicable = 0, bParsed = 0;
        for (const { list } of Object.values(semesters)) {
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
        return (
          <section key={code} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button type="button" onClick={() => toggle(code)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
              <span className={`text-slate-400 transition-transform ${isOpen(code) ? "rotate-90" : ""}`}>▶</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-900">{BRANCH_LABELS[code] ?? branches[code] ?? code}</p>
                <p className="text-[11px] text-slate-500">
                  {Object.keys(semesters).length} semesters · {bParsed} parsed · {bMissing} missing
                </p>
              </div>
              <div className="w-24 shrink-0">
                <div className="h-2 overflow-hidden rounded-full bg-rose-100">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${bPct}%` }} />
                </div>
                <p className="mt-0.5 text-right text-[10px] font-semibold text-slate-600">{bPct}%</p>
              </div>
            </button>

            {isOpen(code) && (
              <div className="flex flex-col gap-4 border-t border-slate-100 px-3 pb-4 pt-3 sm:px-4">
                {Object.entries(semesters)
                  .sort(([a], [b]) => Number(a) - Number(b))
                  .map(([sem, { list }]) => (
                    <div key={sem}>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Semester {sem}</p>
                      <div className="grid gap-1.5">
                        {list.map((r) => {
                          const { exams } = coverageOf(r);
                          const win = windowOf(r);
                          const miss = EXAMS.filter((e, i) => i >= win.start && i <= win.end && exams[e] === "missing").length;
                          return (
                            <div
                              key={`${r.code}-${r.semester}`}
                              className="flex flex-col gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-2.5 py-2 sm:flex-row sm:items-center sm:gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono text-xs font-semibold text-slate-900">{r.code}</span>
                                  <span className="truncate text-xs text-slate-700">{r.title || r.subject_full_name || "—"}</span>
                                  {r.in_db && <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[9px] font-semibold text-blue-700">In app</span>}
                                  {r.variant_papers > 0 && (
                                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">+{r.variant_papers} makeup/supp</span>
                                  )}
                                </div>
                                {miss > 0 && <p className="mt-0.5 text-[10px] font-medium text-rose-600">{miss} paper{miss > 1 ? "s" : ""} missing</p>}
                              </div>
                              <div className="w-full sm:w-[22rem]">
                                <ExamCells exams={exams} win={win} />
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
