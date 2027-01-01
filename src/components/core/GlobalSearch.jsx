import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../../utils/supabase";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { ROUTES } from "../../routes/paths";
import useOutsideClick from "../../hooks/useOutsideClick";
import "../../styles/core/GlobalSearch.scss";

const GROUPS = [
  { kind: "subject", label: "Subjects" },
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

function titleCase(text) {
  const t = (text || "").trim();
  if (!t) return t;
  return /[a-z]/.test(t) && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

// Global search shown in the student header: one box for subjects (name or
// code), question text and VTU syllabus. Backed by the global_search RPC.
export default function GlobalSearch() {
  const navigate = useNavigate();
  const { setBranchId, setSemester, setSubject } = useSelectedSubject();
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
    }, 250);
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
    if (item.kind === "subject" || item.kind === "question") {
      if (item.subject_id) {
        if (item.branch_id) setBranchId(item.branch_id);
        if (item.semester != null) setSemester(Number(item.semester));
        setSubject({
          id: item.subject_id,
          full_name: item.kind === "subject" ? titleCase(item.title) : undefined,
          canonical_name: item.code,
          branch_id: item.branch_id,
          semester: item.semester != null ? Number(item.semester) : undefined,
        });
      }
      navigate(ROUTES.mostAppeared);
      return;
    }
    // Syllabus result: open the syllabus search page with this course ready.
    if (item.subject_id && item.branch_id) setBranchId(item.branch_id);
    if (item.semester != null) setSemester(Number(item.semester));
    if (item.subject_id) {
      setSubject({
        id: item.subject_id,
        full_name: titleCase(item.title),
        canonical_name: item.code,
        branch_id: item.branch_id,
        semester: item.semester != null ? Number(item.semester) : undefined,
      });
    }
    navigate(ROUTES.syllabusSearch, { state: { openSyllabusFor: { code: item.code, semester: item.semester } } });
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      close();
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
        aria-label="Search subjects and questions"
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
          placeholder="Search subject, code or question…"
          aria-label="Search subjects, codes or questions"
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
          <button type="button" className="global-search__clear" aria-label="Clear search" onClick={() => {
              setQuery("");
              setResults([]);
              reqId.current += 1;
            }}
          >
            ✕
          </button>
        ) : null}
      </label>

      {expanded && query.trim().length >= 2 ? (
        <div className="global-search__panel" role="listbox" aria-label="Search results">
          {loading && !flat.length ? <p className="global-search__status">Searching…</p> : null}
          {!loading && !flat.length ? (
            <p className="global-search__status">No matches for “{query.trim()}”. Try a code like BCS501.</p>
          ) : null}
          {grouped.map((g) => (
            <div key={g.kind} className="global-search__group">
              <p className="global-search__group-label">{g.label}</p>
              {g.items.map((item) => {
                const index = flat.indexOf(item);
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
                        {item.subtitle ? <span>{item.subtitle}</span> : null}
                      </span>
                    </span>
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
