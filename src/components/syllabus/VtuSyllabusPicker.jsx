import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useToast } from "../../context/ToastContext";
import {
  useGetVtuSyllabusContentQuery,
  useGetVtuSyllabusListQuery,
} from "../../store/contentApi";
import { copyText, parseSyllabusModules } from "../../utils/vtuSyllabusText";

const SCHEMES = [2022, 2025];
const ALL_BRANCHES = "All branches";
const SEMESTER_PAIRS = [
  { label: "1 & 2", values: [1, 2] },
  { label: "3 & 4", values: [3, 4] },
  { label: "5 & 6", values: [5, 6] },
  { label: "7 & 8", values: [7, 8] },
];

const btnCopy =
  "shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 active:bg-indigo-100";
const btnAdd =
  "shrink-0 rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white active:bg-indigo-700";

function codeFromSubjectName(name) {
  const m = String(name ?? "").match(/([A-Z0-9]+[A-Z][0-9]{3}[A-Z]?)$/);
  return m ? m[1] : null;
}

function courseCode(row) {
  // 2025 scheme rows are stored as 1B/2B + code (e.g. 1BCS302); show plain code
  return row.scheme === 2025 && /^[12]B/.test(row.code) ? row.code.slice(2) : row.code;
}

function schemeOfSubject(subject) {
  const names = (subject?.scheme_names ?? []).join(" ");
  return /2025/.test(names) ? 2025 : 2022;
}

function ModuleCard({ mod, onCopy, onAdd }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start justify-between gap-2 text-left"
        aria-expanded={open}
      >
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
            Module {mod.n}
          </p>
          <p className={`text-sm text-slate-900 ${open ? "" : "line-clamp-2"}`}>
            {mod.title || "Syllabus content"}
          </p>
        </div>
        <span className="mt-1 shrink-0 text-slate-400" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      {open && (
        <div className="mt-2 max-h-52 overflow-y-auto whitespace-pre-line rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
          {mod.text}
        </div>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          className={btnCopy}
          onClick={async () => {
            const ok = await onCopy(mod);
            setOpen(!ok ? true : open);
          }}
        >
          Copy
        </button>
        <button type="button" className={btnAdd} onClick={() => onAdd(mod)}>
          Add to box
        </button>
      </div>
    </li>
  );
}

// Loads the official VTU syllabus into the syllabus search box. Opens on
// the student's own subject when we can match it; otherwise on a course
// list. Modules can be copied / added one by one or all at once.
export default function VtuSyllabusPicker({ onClose, onPick, subject }) {
  const { showToast } = useToast();
  const subjectScheme = useMemo(() => schemeOfSubject(subject), [subject]);
  const subjectCode = codeFromSubjectName(subject?.canonical_name);

  const [pickedId, setPickedId] = useState(null);
  const [browsing, setBrowsing] = useState(false);
  const [scheme, setScheme] = useState(subjectScheme);
  const [branch, setBranch] = useState(ALL_BRANCHES);
  const [semester, setSemester] = useState(subject?.semester ?? null);
  const [search, setSearch] = useState("");
  const { data: rows = [], isLoading, isError } = useGetVtuSyllabusListQuery(scheme);

  // Open on the student's own course when it can be matched.
  const autoMatch = useMemo(
    () => (subjectCode ? rows.find((r) => courseCode(r) === subjectCode) ?? null : null),
    [rows, subjectCode],
  );
  const selectedId = pickedId ?? autoMatch?.id ?? null;
  const view = !browsing && selectedId ? "course" : "browse";

  const selected = rows.find((r) => r.id === selectedId) ?? null;
  const {
    data: content,
    isFetching: contentLoading,
    isError: contentError,
  } = useGetVtuSyllabusContentQuery(selectedId, { skip: !selectedId });

  const { modules } = useMemo(
    () => parseSyllabusModules(content?.content),
    [content],
  );
  const fullText = useMemo(() => modules.map((m) => m.text).join("\n\n"), [modules]);

  const semPair = SEMESTER_PAIRS.find((p) => p.values.includes(semester));
  const branches = useMemo(() => {
    const set = new Set();
    rows.forEach((r) => (r.branches ?? []).forEach((b) => set.add(b)));
    return [ALL_BRANCHES, ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (semester != null && r.semester !== semester) return false;
        if (branch !== ALL_BRANCHES) {
          const common = r.semester != null && r.semester <= 2;
          if (!(r.branches ?? []).includes(branch) && !common) return false;
        }
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          courseCode(r).toLowerCase().includes(q) ||
          r.code.toLowerCase().includes(q)
        );
      })
      .slice(0, 300);
  }, [rows, semester, branch, search]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  async function handleCopy(mod) {
    const ok = await copyText(mod ? mod.text : fullText);
    showToast(
      ok
        ? mod
          ? `Module ${mod.n} copied`
          : "Entire syllabus copied"
        : mod
          ? "Couldn’t copy automatically — long-press the module text to copy it."
          : "Couldn’t copy automatically — tap “Use entire syllabus” instead.",
      ok ? {} : { type: "error" },
    );
    return ok;
  }

  function handleAdd(mod) {
    onPick(mod.text, "append");
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="VTU syllabus"
        className="flex h-[88vh] w-full max-w-lg flex-col rounded-t-2xl bg-white shadow-2xl sm:h-[85vh] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              {view === "course" && selected
                ? `Syllabus — ${courseCode(selected)}`
                : "Choose your VTU syllabus"}
            </h2>
            {view === "course" && selected ? (
              <div className="mt-1 flex min-w-0 items-center gap-1.5">
                <span className="shrink-0 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                  {scheme} Scheme
                </span>
                <p className="min-w-0 line-clamp-1 text-xs text-slate-500">{selected.title}</p>
              </div>
            ) : (
              <p className="mt-0.5 text-xs text-slate-500">
                Pick your scheme, branch and course.
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {view === "course" && (
              <button
                type="button"
                onClick={() => setBrowsing(true)}
                className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 active:bg-slate-100"
              >
                Change course
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        <div className="border-b border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-slate-50 px-4 py-3">
          <div className="mb-2 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-slate-900">Choose your syllabus scheme</p>
              <p className="mt-0.5 text-xs leading-snug text-slate-600">
                Select the year printed on your official VTU syllabus.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-indigo-100 bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
              Step 1
            </span>
          </div>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Select a VTU syllabus scheme</legend>
            {SCHEMES.map((s) => {
              const selectedScheme = scheme === s;
              return (
                <label
                  key={s}
                  className={`relative flex min-h-[4.25rem] cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 transition-all focus-within:outline-none focus-within:ring-2 focus-within:ring-indigo-400 focus-within:ring-offset-2 ${
                    selectedScheme
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-md shadow-indigo-200"
                      : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50"
                  }`}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name="vtu-syllabus-scheme"
                    value={s}
                    checked={selectedScheme}
                    onChange={() => {
                      setScheme(s);
                      setPickedId(null);
                      setBrowsing(true);
                    }}
                  />
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold tracking-tight ${
                      selectedScheme ? "bg-white/15 text-white" : "bg-indigo-50 text-indigo-700"
                    }`}
                    aria-hidden="true"
                  >
                    {s}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{s} Scheme</span>
                    <span className={`mt-0.5 block text-[10px] leading-tight ${selectedScheme ? "text-indigo-100" : "text-slate-500"}`}>
                      VTU curriculum
                    </span>
                  </span>
                  {selectedScheme && (
                    <span className="absolute right-2 top-2 text-white" aria-hidden="true">
                      <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none">
                        <path d="m4.5 10 3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  )}
                </label>
              );
            })}
          </fieldset>
          <p className="mt-2 text-[11px] leading-snug text-slate-500">
            Not sure? Check the scheme year on the first page of your syllabus.
          </p>
        </div>

        {view === "course" ? (
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto bg-slate-50 px-4 py-3">
            {(!selected || contentLoading) && (
              <p className="py-6 text-center text-sm text-slate-500">Loading syllabus…</p>
            )}
            {contentError && (
              <p className="py-6 text-center text-sm text-red-600">
                Couldn’t load this syllabus. Please try again.
              </p>
            )}
            {selected && !contentLoading && !contentError && modules.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-500">
                No module text found for this course.
              </p>
            )}
            {modules.length > 0 && (
              <ul className="space-y-2">
                {modules.map((mod) => (
                  <ModuleCard
                    key={mod.n}
                    mod={mod}
                    onCopy={handleCopy}
                    onAdd={handleAdd}
                  />
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-3 border-b border-slate-100 px-4 py-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-medium text-slate-600">
                  Branch
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900"
                  >
                    {branches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-600">
                  Semester
                  <select
                    value={semPair?.values[0] ?? ""}
                    onChange={(e) => setSemester(e.target.value ? Number(e.target.value) : null)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900"
                  >
                    <option value="">All</option>
                    {SEMESTER_PAIRS.map((p) => (
                      <option key={p.label} value={p.values[0]}>
                        Sem {p.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search course name or code (e.g. BCS302)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {isLoading && <p className="p-4 text-sm text-slate-500">Loading courses…</p>}
              {isError && (
                <p className="p-4 text-sm text-red-600">
                  Couldn’t load the syllabus list. Please try again.
                </p>
              )}
              {!isLoading && !isError && visible.length === 0 && (
                <p className="p-4 text-sm text-slate-500">No course matches these filters.</p>
              )}
              <ul className="divide-y divide-slate-100">
                {visible.map((r) => {
                  const isSubject = subjectCode && courseCode(r) === subjectCode;
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setPickedId(r.id);
                          setBrowsing(false);
                        }}
                        className="w-full px-4 py-3 text-left active:bg-slate-50"
                      >
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                            {courseCode(r)}
                          </span>
                          {r.semester != null && (
                            <span className="text-[11px] text-slate-500">Sem {r.semester}</span>
                          )}
                          {isSubject && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              your subject
                            </span>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-900">{r.title}</p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 px-4 py-3">
          <button
            type="button"
            disabled={!fullText}
            onClick={() => handleCopy(null)}
            className="rounded-xl border border-indigo-600 py-2.5 text-sm font-semibold text-indigo-700 disabled:opacity-50"
          >
            Copy entire syllabus
          </button>
          <button
            type="button"
            disabled={!fullText}
            onClick={() => onPick(fullText, "replace")}
            className="rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            Use entire syllabus
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
