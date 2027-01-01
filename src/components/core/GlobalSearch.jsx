import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../utils/supabase";
import {
  PUBLIC_VTU_PROGRAM_ID,
  PUBLIC_VTU_UNIVERSITY_ID,
  useSelectedSubject,
} from "../../context/SelectedSubjectContext";
import { useQuestionFilterSelections } from "../../context/QuestionFiltersContext";
import { ROUTES } from "../../routes/paths";
import useOutsideClick from "../../hooks/useOutsideClick";
import "../../styles/core/GlobalSearch.scss";

const GROUPS = [
  { kind: "subject", label: "Subjects" },
  { kind: "topic", label: "Topics" },
  { kind: "question", label: "Questions" },
  { kind: "syllabus", label: "Syllabus" },
];
const PER_GROUP = 5;
const LIMIT = 24;

function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" {...props}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </svg>
  );
}

function ArrowRightIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function titleCase(text) {
  const t = (text || "").trim();
  if (!t) return t;
  return /[a-z]/.test(t) && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

function formatFilterPreview(item) {
  const tags = [];
  if (item.semester != null) tags.push(`Sem ${item.semester}`);
  if (item.scheme_id && item.scheme_count > 1 && item.scheme_name) {
    tags.push(item.scheme_name.replace(/\s*Scheme\s*$/i, ""));
  }
  if (item.topic_name && item.kind === "question") tags.push(item.topic_name);
  if (item.kind === "question" && item.marks != null) tags.push(`${item.marks}M`);
  if (item.kind === "question" && item.question_type) {
    tags.push(item.question_type.charAt(0).toUpperCase() + item.question_type.slice(1));
  }
  return tags.slice(0, 3);
}

// Global search shown in the student header: one box for subjects (name or
// code), topics, question text and VTU syllabus. Clicking a result lands on
// Top Questions with branch, semester, subject and matching facet filters preselected.
export default function GlobalSearch() {
  const navigate = useNavigate();
  const { universityId, programId, selectAcademicContext } = useSelectedSubject();
  const { applyPresetFilters } = useQuestionFilterSelections();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const reqId = useRef(0);

  useOutsideClick(rootRef, () => {
    setOpen(false);
    setMobileOpen(false);
  });

  // Press "/" outside form inputs to jump straight into global search on desktop.
  useEffect(() => {
    function handleGlobalShortcut(event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || event.target?.isContentEditable) return;
      event.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    }
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return undefined;
    const id = ++reqId.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const { data, error } = await supabase.rpc("global_search", { q, lim: LIMIT });
      if (id !== reqId.current) return;
      setResults(error ? [] : data ?? []);
      setActive(0);
      setLoading(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 30);
    return () => window.clearTimeout(timer);
  }, [mobileOpen]);

  const grouped = useMemo(
    () =>
      GROUPS.map((g) => ({ ...g, items: results.filter((r) => r.kind === g.kind).slice(0, PER_GROUP) })).filter(
        (g) => g.items.length,
      ),
    [results],
  );
  const flat = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  function close() {
    setOpen(false);
    setMobileOpen(false);
  }

  function pick(item) {
    close();
    setQuery("");
    setResults([]);
    reqId.current += 1;

    const nextUniversityId = universityId ?? PUBLIC_VTU_UNIVERSITY_ID;
    const nextProgramId = programId ?? PUBLIC_VTU_PROGRAM_ID;
    const nextSemester = item.semester != null ? Number(item.semester) : null;
    const subjectFullName = titleCase(item.subject_name || (item.kind === "subject" || item.kind === "syllabus" ? item.title : "")) || item.code;

    if (item.subject_id) {
      const nextSubject = {
        id: item.subject_id,
        full_name: subjectFullName,
        canonical_name: item.code || subjectFullName,
        branch_id: item.branch_id ?? null,
        branch_name: item.branch_name ?? undefined,
        semester: nextSemester ?? undefined,
        scheme_names: item.scheme_name ? [item.scheme_name] : undefined,
      };

      const schemeIds = item.scheme_id && Number(item.scheme_count) > 1 ? [item.scheme_id] : [];
      const topics = item.topic_name ? [item.topic_name] : [];
      const marks = item.kind === "question" && item.marks != null ? [Number(item.marks)] : [];
      const types = item.kind === "question" && item.question_type ? [item.question_type] : [];

      // Set preset filters before updating subject so GlobalFilterBar preserves them.
      applyPresetFilters({
        subjectId: item.subject_id,
        schemeIds,
        topics,
        marks,
        types,
        appearances: [],
      });

      selectAcademicContext({
        universityId: nextUniversityId,
        programId: nextProgramId,
        branchId: item.branch_id ?? undefined,
        semester: nextSemester,
        subject: nextSubject,
      });

      navigate(ROUTES.mostAppeared);
      return;
    }

    // Fallback for syllabus-only courses that don't have parsed papers yet.
    if (item.branch_id || nextSemester != null) {
      selectAcademicContext({
        universityId: nextUniversityId,
        programId: nextProgramId,
        branchId: item.branch_id ?? undefined,
        semester: nextSemester,
        subject: null,
      });
    }
    navigate(ROUTES.syllabusSearch, { state: { openSyllabusFor: { code: item.code, semester: item.semester } } });
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      close();
      inputRef.current?.blur();
      return;
    }
    if (!flat.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (i + 1) % flat.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (i - 1 + flat.length) % flat.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      pick(flat[active]);
    }
  }

  const expanded = open || mobileOpen;

  return (
    <div
      ref={rootRef}
      className={`global-search${expanded ? " global-search--open" : ""}${mobileOpen ? " global-search--mobile-open" : ""}`}
      role="search"
    >
      <button
        type="button"
        className="global-search__mobile-trigger"
        aria-label="Search subjects, topics and questions"
        onClick={() => setMobileOpen(true)}
      >
        <SearchIcon className="global-search__icon" />
      </button>
      <label className="global-search__field">
        <SearchIcon className="global-search__icon" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search subject, code, topic or question…"
          aria-label="Search subjects, codes, topics or questions"
          autoComplete="off"
          enterKeyHint="search"
          onChange={(event) => {
            const next = event.target.value.slice(0, 80);
            setQuery(next);
            reqId.current += 1;
            if (next.trim().length < 2) {
              setResults([]);
              setLoading(false);
            }
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {query ? (
          <button
            type="button"
            className="global-search__clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setResults([]);
              reqId.current += 1;
              inputRef.current?.focus();
            }}
          >
            ✕
          </button>
        ) : (
          <kbd className="global-search__kbd" aria-hidden="true">/</kbd>
        )}
      </label>
      {mobileOpen ? (
        <button
          type="button"
          className="global-search__mobile-cancel"
          onClick={close}
        >
          Cancel
        </button>
      ) : null}

      {expanded && query.trim().length >= 2 ? (
        <div className="global-search__panel" role="listbox" aria-label="Search results">
          {loading && !flat.length ? <p className="global-search__status">Searching…</p> : null}
          {!loading && !flat.length ? (
            <p className="global-search__status">No matches for “{query.trim()}”. Try a code like BCS501 or a topic like deadlock.</p>
          ) : null}
          {grouped.map((g) => (
            <div key={g.kind} className="global-search__group">
              <p className="global-search__group-label">
                <span>{g.label}</span>
                <span className="global-search__group-hint">
                  {g.kind === "syllabus" ? "Opens questions or syllabus" : "Opens Top Questions"}
                </span>
              </p>
              {g.items.map((item) => {
                const index = flat.indexOf(item);
                const tags = formatFilterPreview(item);
                return (
                  <button
                    key={`${item.kind}-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    className={`global-search__item${index === active ? " global-search__item--active" : ""}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => pick(item)}
                  >
                    <span className="global-search__item-main">
                      <span className="global-search__item-title">{titleCase(item.title) || item.code}</span>
                      <span className="global-search__item-meta">
                        {item.code ? <span className="global-search__code">{item.code}</span> : null}
                        {item.kind !== "subject" && item.subject_name ? (
                          <span className="global-search__subject-pill">{titleCase(item.subject_name)}</span>
                        ) : null}
                        {item.kind === "subject" && item.branch_name ? (
                          <span className="global-search__meta-text">{item.branch_name}</span>
                        ) : null}
                        {tags.map((tag) => (
                          <span key={tag} className="global-search__tag">{tag}</span>
                        ))}
                        {!item.subject_id ? (
                          <span className="global-search__tag global-search__tag--syllabus">Syllabus only</span>
                        ) : null}
                      </span>
                    </span>
                    <ArrowRightIcon className="global-search__arrow" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
