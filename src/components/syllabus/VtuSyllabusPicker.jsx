import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useToast } from "../../context/ToastContext";
import {
  useGetVtuSyllabusContentQuery,
  useGetVtuSyllabusListQuery,
} from "../../store/contentApi";
import {
  copyText,
  getSubjectCourseCode,
  guessSchemeFromCourseCode,
  matchVtuSyllabusCourse,
  parseSyllabusModules,
  syllabusRowMatchesSelection,
} from "../../utils/vtuSyllabusText";
import { getVtuSyllabusProvenance } from "../../utils/vtuSyllabusProvenance";
import SearchableSelect from "../core/SearchableSelect";
import "../../styles/component/VtuSyllabusPicker.scss";

const SCHEMES = [2022, 2025];
const ALL_BRANCHES = "All branches";
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 8];

function subjectLabel(subject) {
  return subject?.full_name || subject?.canonical_name || "Selected subject";
}

function selectedSemester(subject) {
  const semester = Number(subject?.semester);
  return Number.isInteger(semester) && semester >= 1 && semester <= 8 ? semester : null;
}

function SourceNote({ provenance }) {
  const verified = provenance?.contentVerified === true && Boolean(provenance?.officialUrl);
  return (
    <div className={`vtu-picker__source${verified ? " vtu-picker__source--verified" : ""}`} role="note">
      <span className="vtu-picker__source-mark" aria-hidden="true">
        {verified ? "✓" : "i"}
      </span>
      <div className="vtu-picker__source-copy">
        <p className="vtu-picker__source-title">
          {provenance ? (verified ? "Checked against VTU" : "Stored syllabus content") : "Checking syllabus provenance"}
        </p>
        <p className="vtu-picker__source-detail">
          {provenance
            ? verified
              ? `This course’s module content was checked against the official VTU syllabus. The stored text is unchanged since that check${provenance.verifiedAt ? ` (${provenance.verifiedAt})` : ""}.`
              : "This text is available in Smart Score, but its stored provenance has not been verified here."
            : "We are checking the course identity and stored text; it will not be labelled verified until that check completes."}
          {" "}
          <a href={verified ? provenance.officialUrl : "https://vtu.ac.in/b-e-scheme-syllabus/"} target="_blank" rel="noreferrer">
            {verified ? "Open official source" : "Browse the official VTU syllabus index"}
          </a>
        </p>
      </div>
    </div>
  );
}

function ModuleCard({ module, index, onCopy, onAdd, courseId }) {
  const [open, setOpen] = useState(index === 0);
  const contentId = `vtu-module-content-${courseId}-${module.n}`;

  return (
    <li className="vtu-picker__module">
      <div className="vtu-picker__module-header">
        <button
          type="button"
          className="vtu-picker__module-toggle"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={contentId}
        >
          <span className="vtu-picker__module-number" aria-label={`Module ${module.n}`}><span className="vtu-picker__module-word" aria-hidden="true">Module </span>{module.n}</span>
          <span className="vtu-picker__module-title">{module.title || "Syllabus content"}</span>
          <span className={`vtu-picker__chevron${open ? " vtu-picker__chevron--open" : ""}`} aria-hidden="true">⌄</span>
        </button>
        <div className="vtu-picker__module-actions">
          <button type="button" className="vtu-picker__text-button vtu-picker__text-button--compact" onClick={() => onCopy(module)} aria-label={`Copy module ${module.n}`}>
            <span aria-hidden="true">⧉</span><span className="vtu-picker__action-label">Copy</span>
          </button>
          <button type="button" className="vtu-picker__add-button vtu-picker__add-button--compact" onClick={() => onAdd(module)} aria-label={`Add module ${module.n} to the syllabus box`}>
            <span aria-hidden="true">+</span><span className="vtu-picker__action-label">Add</span>
          </button>
        </div>
      </div>
      {open ? (
        <div id={contentId} className="vtu-picker__module-body" tabIndex="-1">
          {module.text}
        </div>
      ) : null}
    </li>
  );
}

function ErrorState({ message, onRetry, compact = false }) {
  return (
    <div className={`vtu-picker__state vtu-picker__state--error${compact ? " vtu-picker__state--compact" : ""}`} role="alert">
      <p className="vtu-picker__state-title">{message}</p>
      <p className="vtu-picker__state-copy">The stored syllabus was not changed.</p>
      <button type="button" className="vtu-picker__retry" onClick={onRetry}>Try again</button>
    </div>
  );
}

function EmptyState({ title, copy }) {
  return (
    <div className="vtu-picker__state">
      <span className="vtu-picker__state-icon" aria-hidden="true">—</span>
      <p className="vtu-picker__state-title">{title}</p>
      <p className="vtu-picker__state-copy">{copy}</p>
    </div>
  );
}

// Loads a stored VTU syllabus for the selected subject into the syllabus box.
// This component never substitutes a different code, title, or scheme.
export default function VtuSyllabusPicker({ onClose, onPick, subject, initialSearch = "" }) {
  const { showToast } = useToast();
  const dialogRef = useRef(null);
  const closeButtonRef = useRef(null);
  const returnFocusRef = useRef(null);
  const subjectCode = getSubjectCourseCode(subject);
  const subjectSemester = selectedSemester(subject);
  const subjectScheme = Number(subject?.scheme);
  const guessedScheme = guessSchemeFromCourseCode(subjectCode);
  const [manualScheme, setManualScheme] = useState(() =>
    (Number.isInteger(subjectScheme) && SCHEMES.includes(subjectScheme) ? subjectScheme : null),
  );
  const [pickedId, setPickedId] = useState(null);
  const [browseOpen, setBrowseOpen] = useState(false);
  const [branch, setBranch] = useState(ALL_BRANCHES);
  const [semester, setSemester] = useState(subjectSemester);
  const [search, setSearch] = useState(initialSearch);

  // Both scheme lists are small and cached; loading both lets the scheme be
  // derived from the course code without a follow-up render cycle.
  const list2022 = useGetVtuSyllabusListQuery(2022);
  const list2025 = useGetVtuSyllabusListQuery(2025);
  const lists = { 2022: list2022, 2025: list2025 };

  const scheme = useMemo(() => {
    if (manualScheme) return manualScheme;
    if (!subjectCode) return null;
    if (!guessedScheme) return null;
    const loaded = (value) => !lists[value].isLoading && !lists[value].isFetching;
    if (loaded(guessedScheme) && matchVtuSyllabusCourse(lists[guessedScheme].data ?? [], subject, guessedScheme)) {
      return guessedScheme;
    }
    const other = SCHEMES.find((value) => value !== guessedScheme);
    if (other && loaded(other) && matchVtuSyllabusCourse(lists[other].data ?? [], subject, other)) return other;
    return guessedScheme;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- lists entries change identity only when a query updates
  }, [manualScheme, subjectCode, guessedScheme, subject, list2022.data, list2022.isLoading, list2022.isFetching, list2025.data, list2025.isLoading, list2025.isFetching]);

  const activeList = scheme ? lists[scheme] : null;
  const rows = useMemo(() => activeList?.currentData ?? activeList?.data ?? [], [activeList?.currentData, activeList?.data]);
  const listLoading = Boolean(activeList?.isLoading);
  const listFetching = Boolean(activeList?.isFetching);
  const listError = Boolean(activeList?.isError);
  const refetchList = activeList?.refetch;

  const exactCourse = useMemo(
    () => matchVtuSyllabusCourse(rows, subject, scheme),
    [rows, scheme, subject],
  );
  const selected = subjectCode ? exactCourse : rows.find((row) => String(row.id) === String(pickedId)) ?? null;
  const showCourse = Boolean(subjectCode || selected);

  const {
    currentData: content,
    isLoading: contentLoading,
    isFetching: contentFetching,
    isError: contentError,
    refetch: refetchContent,
  } = useGetVtuSyllabusContentQuery(selected?.id, { skip: !selected?.id });

  const contentMatches = syllabusRowMatchesSelection(content, selected);
  const contentForDisplay = contentMatches ? content : null;
  const [provenanceState, setProvenanceState] = useState(null);
  const provenanceKey = `${selected?.id ?? "none"}:${selected?.scheme ?? scheme}:${contentForDisplay?.code ?? ""}:${contentForDisplay?.content ?? ""}`;
  const provenance = provenanceState?.key === provenanceKey ? provenanceState.result : null;
  const { modules, other } = useMemo(
    () => parseSyllabusModules(contentForDisplay?.content),
    [contentForDisplay],
  );
  const fullText = useMemo(
    () => modules.length ? modules.map((module) => module.text).join("\n\n") : other,
    [modules, other],
  );

  const branches = useMemo(() => {
    const values = new Set();
    rows.forEach((row) => (row.branches ?? []).forEach((value) => values.add(value)));
    return [ALL_BRANCHES, ...Array.from(values).sort((a, b) => a.localeCompare(b))];
  }, [rows]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows
      .filter((row) => {
        if (semester != null && row.semester !== semester) return false;
        if (branch !== ALL_BRANCHES && !(row.branches ?? []).includes(branch)) return false;
        if (!query) return true;
        return [row.title, row.code].some((value) => String(value ?? "").toLowerCase().includes(query));
      })
      .slice(0, 300);
  }, [branch, rows, search, semester]);

  useEffect(() => {
    let cancelled = false;
    if (!contentForDisplay || !selected) return undefined;
    const key = provenanceKey;
    getVtuSyllabusProvenance({
      scheme: selected.scheme ?? scheme,
      code: contentForDisplay.code,
      content: contentForDisplay.content,
    }).then((result) => {
      if (!cancelled) setProvenanceState({ key, result });
    }).catch(() => {
      if (!cancelled) setProvenanceState({ key, result: { contentVerified: false, officialUrl: null, verifiedAt: null } });
    });
    return () => {
      cancelled = true;
    };
  }, [contentForDisplay, provenanceKey, scheme, selected]);

  useEffect(() => {
    returnFocusRef.current = document.activeElement;
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      if (returnFocusRef.current && typeof returnFocusRef.current.focus === "function") {
        returnFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, []);

  function handleDialogKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(dialogRef.current?.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ) ?? []);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }


  function selectScheme(next) {
      setManualScheme(next);
    setPickedId(null);
    setBrowseOpen(false);
  }


  async function handleCopy(module) {
    const ok = await copyText(module ? module.text : fullText);
    showToast(
      ok
        ? module ? `Module ${module.n} copied` : "Entire syllabus copied"
        : "Couldn’t copy automatically — select the visible text and copy it.",
      ok ? {} : { type: "error" },
    );
  }

  function handleAdd(module) {
    const text = module ? module.text : fullText;
    if (!text) return;
    onPick?.(text, module ? "append" : "replace");
    showToast(module ? `Module ${module.n} added to the syllabus box` : "Syllabus added to the syllabus box");
  }

  const listBusy = listLoading || listFetching;
  const contentBusy = contentLoading || contentFetching;
  const schemePrompt = !scheme;
  const noExactMatch = Boolean(subjectCode && scheme && !listBusy && !listError && !exactCourse);

  return createPortal(
    <div
      className="vtu-picker"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="vtu-picker__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vtu-picker-title"
        aria-describedby="vtu-picker-description"
        onKeyDown={handleDialogKeyDown}
      >
        <div className="vtu-picker__grabber" aria-hidden="true"><span /></div>
        <header className="vtu-picker__header">
          <div className="vtu-picker__heading">
            <span className="vtu-picker__eyebrow">VTU syllabus library</span>
            <h2 id="vtu-picker-title">{subjectCode ? subjectLabel(subject) : "Choose a VTU syllabus"}</h2>
            <p id="vtu-picker-description">
              {subjectCode
                ? "Choose a scheme to view only the exact course code for this subject."
                : "Choose a scheme, then browse the stored course syllabi."}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="vtu-picker__close"
            onClick={onClose}
            aria-label="Close VTU syllabus picker"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <div className="vtu-picker__controls">
          <div className="vtu-picker__scheme" role="group" aria-label="VTU syllabus scheme">
            <span className="vtu-picker__scheme-label">Scheme</span>
            <div className="vtu-picker__scheme-options">
              {SCHEMES.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`vtu-picker__scheme-chip${scheme === value ? " vtu-picker__scheme-chip--active" : ""}`}
                  aria-pressed={scheme === value}
                  onClick={() => selectScheme(scheme === value ? null : value)}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
          {subjectCode ? (
            <div className="vtu-picker__context" aria-label="Selected course context">
              <span><b>Course</b> {subjectCode}</span>
              {subjectSemester ? <span><b>Semester</b> {subjectSemester}</span> : null}
            </div>
          ) : null}
        </div>

        <div className="vtu-picker__body" aria-busy={listBusy || contentBusy}>
          {schemePrompt ? (
            <EmptyState
              title="Select a scheme to begin"
              copy="The same course can have different codes and module content in different VTU schemes. Nothing will be substituted automatically."
            />
          ) : listError ? (
            <ErrorState message="The VTU syllabus list is unavailable right now." onRetry={refetchList} />
          ) : listBusy ? (
            <div className="vtu-picker__state" role="status">
              <span className="vtu-picker__spinner" aria-hidden="true" />
              <p className="vtu-picker__state-title">Loading {scheme} scheme courses…</p>
              <p className="vtu-picker__state-copy">We’ll show only returned syllabus records.</p>
            </div>
          ) : showCourse ? (
            <>
              {noExactMatch ? (
                <EmptyState
                  title={`No exact ${scheme} syllabus for ${subjectCode}`}
                  copy="This scheme has no matching stored course code. Try the other scheme instead; no similarly titled course has been substituted."
                />
              ) : selected ? (
                <>
                  <div className="vtu-picker__course-card">
                    <div className="vtu-picker__course-title-row">
                      <div>
                        <span className="vtu-picker__course-kicker">Selected course</span>
                        <h3>{selected.code}</h3>
                        <p>{selected.title || subjectLabel(subject)}</p>
                      </div>
                      <span className="vtu-picker__scheme-badge">{scheme} scheme</span>
                    </div>
                    <div className="vtu-picker__course-meta">
                      {selected.semester ? <span>Semester {selected.semester}</span> : null}
                      {selected.branches?.length ? <span>{selected.branches.join(" · ")}</span> : null}
                    </div>
                    {contentForDisplay ? <SourceNote provenance={provenance} /> : null}
                  </div>
                  {contentBusy ? (
                    <div className="vtu-picker__state vtu-picker__state--compact" role="status">
                      <span className="vtu-picker__spinner" aria-hidden="true" />
                      <p className="vtu-picker__state-title">Loading module content…</p>
                    </div>
                  ) : contentError ? (
                    <ErrorState compact message="This course’s syllabus content could not be loaded." onRetry={refetchContent} />
                  ) : !contentForDisplay ? (
                    <EmptyState title="Syllabus content is unavailable" copy="The course record loaded, but no matching content was returned. Nothing was added to the box." />
                  ) : modules.length === 0 && other ? (
                    <div className="vtu-picker__unsectioned">
                      <div className="vtu-picker__unsectioned-heading">
                        <div>
                          <span className="vtu-picker__course-kicker">Stored syllabus text</span>
                          <h4>This course has no module headings</h4>
                        </div>
                        <div className="vtu-picker__module-actions">
                          <button type="button" className="vtu-picker__text-button vtu-picker__text-button--compact" onClick={() => handleCopy(null)}>Copy</button>
                          <button type="button" className="vtu-picker__add-button vtu-picker__add-button--compact" onClick={() => handleAdd(null)}>Add</button>
                        </div>
                      </div>
                      <div className="vtu-picker__module-body">{other}</div>
                    </div>
                  ) : modules.length === 0 ? (
                    <EmptyState title="No module text is available" copy="This stored course has no readable module sections yet." />
                  ) : (
                    <ol className="vtu-picker__modules" aria-label={`${selected.code} modules`}>
                      {modules.map((module, index) => (
                        <ModuleCard
                          key={`${module.n}-${index}`}
                          module={module}
                          index={index}
                          courseId={selected.id}
                          onCopy={handleCopy}
                          onAdd={handleAdd}
                        />
                      ))}
                    </ol>
                  )}
                </>
              ) : null}
            </>
          ) : (
            <>
              <div className="vtu-picker__browse-tools">
                <label className="vtu-picker__control">
                  <span>Branch</span>
                  <SearchableSelect
                    displayValue={branch}
                    onChange={(option) => setBranch(option?.value ?? ALL_BRANCHES)}
                    options={branches.map((value) => ({ value, label: value }))}
                    getOptionKey={(option) => option.value}
                    getOptionLabel={(option) => option.label}
                    placeholder="All branches"
                    selectionAsPlaceholder
                    clearable={branch !== ALL_BRANCHES}
                    emptyListMessage="No branch matches."
                  />
                </label>
                <label className="vtu-picker__control">
                  <span>Semester</span>
                  <SearchableSelect
                    displayValue={semester != null ? `Semester ${semester}` : ""}
                    onChange={(option) => setSemester(option?.value ?? null)}
                    options={SEMESTERS.map((value) => ({ value, label: `Semester ${value}` }))}
                    getOptionKey={(option) => option.value}
                    getOptionLabel={(option) => option.label}
                    placeholder="All semesters"
                    selectionAsPlaceholder
                    emptyListMessage="No semester matches."
                  />
                </label>
                <label className="vtu-picker__search">
                  <span>Search courses</span>
                  <input value={search} onChange={(event) => setSearch(event.target.value)} type="search" placeholder="Code or course title" />
                </label>
              </div>
              {visibleRows.length === 0 ? (
                <EmptyState title="No course matches these filters" copy="Clear a filter or try another exact course code." />
              ) : (
                <ul className="vtu-picker__course-list" aria-label="VTU courses">
                  {visibleRows.map((row) => (
                    <li key={row.id}>
                      <button type="button" className="vtu-picker__course-option" onClick={() => { setPickedId(row.id); setBrowseOpen(false); }}>
                        <span className="vtu-picker__course-option-code">{row.code}</span>
                        <span className="vtu-picker__course-option-copy">
                          <b>{row.title}</b>
                          <small>{row.semester ? `Semester ${row.semester}` : "Semester not listed"}</small>
                        </span>
                        <span aria-hidden="true">›</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {!subjectCode && selected ? (
            <button type="button" className="vtu-picker__back-link" onClick={() => { setPickedId(null); setBrowseOpen(true); }}>
              ← Browse another course
            </button>
          ) : null}
          {!subjectCode && !showCourse && !browseOpen ? (
            <button type="button" className="vtu-picker__back-link" onClick={() => setBrowseOpen(true)}>
              Browse the {scheme} course list
            </button>
          ) : null}
        </div>

        <footer className="vtu-picker__footer">
          <div className="vtu-picker__footer-copy">
            <strong>{fullText ? (modules.length ? `${modules.length} module${modules.length === 1 ? "" : "s"} ready` : "Syllabus text ready") : "No syllabus selected"}</strong>
            <span className="vtu-picker__footer-hint">Add to the search box or copy text for later.</span>
          </div>
          <div className="vtu-picker__footer-actions">
            <button type="button" className="vtu-picker__secondary-action" disabled={!fullText} onClick={() => handleCopy(null)}>
              Copy all
            </button>
            <button type="button" className="vtu-picker__primary-action" disabled={!fullText} onClick={() => handleAdd(null)}>
              Use entire syllabus
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
