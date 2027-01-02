import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
  PUBLIC_VTU_PROGRAM_ID,
  PUBLIC_VTU_UNIVERSITY_ID,
  useSelectedSubject,
} from "../../context/SelectedSubjectContext";
import {
  useGetPublicVtuBranchesQuery,
  useGetSubjectSemesterOptionsQuery,
  useLazyGetSubjectOptionsQuery,
} from "../../store/contentApi";
import {
  curatePublicSubjects,
  getDefaultBranchId,
  getDefaultSemester,
  pickDefaultSemesterSubject,
} from "../../utils/publicVtuBrowse";
import { ROUTES } from "../../routes/paths";
import { normalizeStudentPathname } from "../../utils/filterBarRoutes";
import SchemeChips from "./SchemeChips";
import SearchableSelect from "./SearchableSelect";
import { BANNER_ERROR, FORM_LABEL } from "../../styles/ui";
import "../../styles/core/SubjectPicker.scss";

function subjectLabel(subject) {
  return subject?.full_name?.trim() || subject?.canonical_name?.trim() || "";
}

function subjectDescription(subject) {
  const code = subject?.canonical_name?.trim();
  const name = subject?.full_name?.trim();
  const schemes = (subject?.scheme_names ?? []).map(shortSchemeName).filter(Boolean).join(", ");
  return [code && name && code !== name ? code : "", schemes].filter(Boolean).join(" · ");
}

// eslint-disable-next-line react-refresh/only-export-components
export function shortSchemeName(name) {
  const match = String(name ?? "").match(/(\d{4})/);
  return match ? match[1] : String(name ?? "").replace(/\s*Scheme\s*$/i, "");
}

function semesterOptionLabel(option) {
  return `Semester ${option.value}`;
}

function BookIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  );
}

const SUBJECT_QUERY_ROUTES = new Set([
  ROUTES.mostAppeared,
  ROUTES.browsePaper,
  ROUTES.mostTopics,
  ROUTES.mostKeywords,
  ROUTES.predicted,
  ROUTES.predictionAnalysis,
  ROUTES.syllabusSearch,
  ROUTES.bookmarks,
]);

function isPublicStudyRoute(pathname) {
  return pathname.startsWith("/questions/") || pathname === ROUTES.syllabusSearch;
}

// Deterministic, stream-aware default: picks the best subject offered in the
// selected branch + semester (most past papers, right stream, core subject).
function pickFeaturedSubject(options, branchText, semester) {
  const curated = curatePublicSubjects(options);
  const pool = curated.length ? curated : options;
  return pickDefaultSemesterSubject(pool, { branchText, semester });
}

const PREDICTION_MIN_PAPERS = 4;

// Subject dropdown row: title, code/schemes line, then past-paper count and
// whether the 40-question prediction is already available (needs 4+ papers).
function renderSubjectOption(option) {
  const papers = Number(option?.paper_count) || 0;
  const ready = papers >= PREDICTION_MIN_PAPERS;
  const desc = subjectDescription(option);
  return (
    <span className="subject-option">
      <span className="subject-option__text">
        <span className="subject-option__label">{subjectLabel(option)}</span>
        {desc ? <span className="subject-option__desc">{desc}</span> : null}
      </span>
      <span className="subject-option__badges">
        <span className="subject-option__badge subject-option__badge--papers">
          {papers} {papers === 1 ? "paper" : "papers"}
        </span>
        {ready ? (
          <span className="subject-option__badge subject-option__badge--ready">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor" aria-hidden="true">
              <path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12z" />
            </svg>
            40 Questions ready
          </span>
        ) : (
          <span className="subject-option__badge subject-option__badge--soon">
            Needs {PREDICTION_MIN_PAPERS - papers} more {PREDICTION_MIN_PAPERS - papers === 1 ? "paper" : "papers"} for prediction
          </span>
        )}
      </span>
    </span>
  );
}

// Shared semester/subject control. Branch is intentionally part of this
// control rather than profile editing: visitors and signed-in students can
// browse the public VTU catalog without mutating account details.
export default function SubjectPicker({ onChange, className = "", compact = false, bar = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = normalizeStudentPathname(location.pathname);
  const { user } = useAuth();
  const {
    branchId,
    setBranchId,
    programId,
    setProgramId,
    universityId,
    setUniversityId,
    subject,
    setSubject,
    semester,
    setSemester,
    selectionReady,
  } = useSelectedSubject();
  const [loadError, setLoadError] = useState("");
  const [schemeFilter, setSchemeFilter] = useState("");
  const [knownSchemes, setKnownSchemes] = useState([]);
  const [subjectFocusSignal, setSubjectFocusSignal] = useState(0);
  const manualChangeRef = useRef(false);
  const hydratedUrlKeyRef = useRef("");
  const hydratedBranchRef = useRef("");
  const autoDefaultedKeyRef = useRef("");
  const isGuest = !user;

  const urlParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const urlBranchId = urlParams.get("branch")?.trim() || "";
  const urlSemRaw = urlParams.get("sem")?.trim() || "";
  const urlSemNumber = urlSemRaw && Number.isInteger(Number(urlSemRaw)) && Number(urlSemRaw) >= 1 && Number(urlSemRaw) <= 8
    ? Number(urlSemRaw)
    : null;
  const urlSubjectId = urlParams.get("subject")?.trim() || "";

  const {
    data: publicBranches = [],
    isFetching: branchesLoading,
    isError: branchesError,
  } = useGetPublicVtuBranchesQuery();

  const branchOptions = useMemo(
    () => publicBranches.filter((branch) => branch?.id),
    [publicBranches],
  );

  const branchLabel = useMemo(
    () => branchOptions.find((branch) => String(branch.id) === String(branchId))?.name ?? "",
    [branchId, branchOptions],
  );

  useEffect(() => {
    // Hydration owns the first academic values. Do not default a branch while
    // the provider is still restoring guest/account storage.
    if (!selectionReady || !branchOptions.length) return;
    if (!programId && isGuest) setProgramId(PUBLIC_VTU_PROGRAM_ID);
    if (!universityId && isGuest) setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    // Apply a deep-linked ?branch= exactly once. Re-applying it on every render
    // raced with a branch the user just picked (the URL is updated in the same
    // tick), flipping the selection back and forth in an infinite loop.
    if (urlBranchId && hydratedBranchRef.current !== urlBranchId) {
      hydratedBranchRef.current = urlBranchId;
      if (branchOptions.some((branch) => String(branch.id) === urlBranchId)) {
        if (String(branchId) !== urlBranchId) setBranchId(urlBranchId);
        return;
      }
    } else if (urlBranchId && manualChangeRef.current) {
      return;
    }
    if (!branchOptions.some((branch) => String(branch.id) === String(branchId))) {
      setBranchId(getDefaultBranchId(branchOptions));
    }
  }, [branchId, branchOptions, isGuest, programId, selectionReady, setBranchId, setProgramId, setUniversityId, universityId, urlBranchId]);

  const { data: semesterOptions = [], error: semesterError } = useGetSubjectSemesterOptionsQuery(
    { branchId, programId },
    { skip: !branchId },
  );

  const semesterOptionObjects = useMemo(() => {
    return [...new Set(semesterOptions.map(Number))]
      .filter((value) => Number.isInteger(value) && value >= 1 && value <= 8)
      .sort((a, b) => a - b)
      .map((value) => ({ value }));
  }, [semesterOptions]);

  const fetchSemesterOptions = useCallback(
    async (search) => {
      const trimmed = search.trim();
      if (!trimmed) return semesterOptionObjects;
      return semesterOptionObjects.filter((option) => String(option.value).includes(trimmed));
    },
    [semesterOptionObjects],
  );

  useEffect(() => {
    // Reset local scheme metadata when the academic selection changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSchemeFilter("");
    setKnownSchemes([]);
  }, [branchId, programId, semester]);

  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();

  // 1. Hydrate deep-linked ?branch=...&sem=...&subject=... URLs cleanly.
  useEffect(() => {
    if (!selectionReady || !branchId) return;
    if (!urlSubjectId && urlSemNumber == null) return;
    const key = `${urlBranchId || branchId}|${urlSemNumber ?? ""}|${urlSubjectId}`;
    if (hydratedUrlKeyRef.current === key) return;
    if (urlBranchId && String(branchId) !== urlBranchId) return;

    const targetSem = urlSemNumber ?? semester;
    if (targetSem != null && semester !== targetSem) {
      setSemester(targetSem);
      return;
    }
    if (!urlSubjectId) {
      hydratedUrlKeyRef.current = key;
      return;
    }
    if (subject && String(subject.id) === urlSubjectId) {
      hydratedUrlKeyRef.current = key;
      return;
    }
    if (targetSem == null) return;

    hydratedUrlKeyRef.current = key;
    let cancelled = false;
    fetchSubjectOptions({ branchId, programId: programId || PUBLIC_VTU_PROGRAM_ID, semester: targetSem, search: "" })
      .unwrap()
      .then((options) => {
        if (cancelled) return;
        const matched = (options || []).find((item) => String(item.id) === urlSubjectId);
        if (matched) {
          setSubject({ ...matched, branch_id: branchId, semester: targetSem });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [branchId, fetchSubjectOptions, programId, selectionReady, semester, setSemester, setSubject, subject, urlBranchId, urlSemNumber, urlSubjectId]);

  // 2. On cold direct visits to public study routes (including Googlebot/AdSense),
  // auto-select the first available semester and a featured subject so the page
  // renders real VTU study content instead of an empty prompt.
  useEffect(() => {
    if (!selectionReady || !branchId || manualChangeRef.current) return;
    if (!isPublicStudyRoute(pathname) || urlSubjectId) return;
    if (subject) return;

    if (semester == null) {
      if (!semesterOptionObjects.length) return;
      const fallbackSem = getDefaultSemester(semesterOptionObjects.map((o) => o.value));
      if (fallbackSem) setSemester(Number(fallbackSem));
      return;
    }

    const autoKey = `${branchId}|${semester}`;
    if (autoDefaultedKeyRef.current === autoKey) return;
    autoDefaultedKeyRef.current = autoKey;

    let cancelled = false;
    fetchSubjectOptions({ branchId, programId: programId || PUBLIC_VTU_PROGRAM_ID, semester, search: "" })
      .unwrap()
      .then((options) => {
        if (cancelled || manualChangeRef.current) return;
        const chosen = pickFeaturedSubject(options || [], branchLabel, semester);
        if (chosen) {
          setSubject({ ...chosen, branch_id: branchId, semester });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [branchId, branchLabel, fetchSubjectOptions, pathname, programId, selectionReady, semester, semesterOptionObjects, setSemester, setSubject, subject, urlSubjectId]);

  // 2b. A restored (saved/deep-linked) subject that is NOT offered for the
  // selected branch + semester (e.g. "Additive Manufacturing" left over from
  // another branch/semester) is dropped, so effect 2 replaces it with a valid
  // subject from the student's own semester.
  useEffect(() => {
    if (!selectionReady || !branchId || semester == null || !subject?.id) return;
    if (manualChangeRef.current) return;
    let cancelled = false;
    fetchSubjectOptions({ branchId, programId: programId || PUBLIC_VTU_PROGRAM_ID, semester, search: "" })
      .unwrap()
      .then(async (options) => {
        if (cancelled) return;
        const list = Array.isArray(options) ? options : [];
        if (list.length === 0) return;
        if (list.some((option) => String(option.id) === String(subject.id))) return;
        // The unfiltered list can be truncated (alphabetically-late subjects
        // like BEE401 "Electric Motors" fall past the cap), so absence there
        // does NOT prove the subject is invalid. Confirm with a targeted
        // search by name/code before dropping anything.
        const term = (subject.full_name || subject.canonical_name || "").trim();
        if (term) {
          try {
            const matches = await fetchSubjectOptions({
              branchId,
              programId: programId || PUBLIC_VTU_PROGRAM_ID,
              semester,
              search: term,
            }).unwrap();
            if (cancelled) return;
            if ((matches || []).some((option) => String(option.id) === String(subject.id))) return;
          } catch {
            return;
          }
        }
        setSubject(null);
        // Drop the stale ?subject= so effect 2 can auto-pick a valid one.
        syncSubjectUrl(branchId, semester, null);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [branchId, fetchSubjectOptions, programId, selectionReady, semester, setSubject, subject?.id]);

  function syncSubjectUrl(nextBranchId, nextSemester, nextSubject) {
    if (!SUBJECT_QUERY_ROUTES.has(pathname)) return;
    const params = new URLSearchParams(location.search);
    if (nextBranchId) params.set("branch", String(nextBranchId));
    else params.delete("branch");
    if (nextSemester != null) params.set("sem", String(nextSemester));
    else params.delete("sem");
    if (nextSubject?.id) params.set("subject", String(nextSubject.id));
    else params.delete("subject");
    const nextSearch = params.toString();
    const target = nextSearch ? `${location.pathname}?${nextSearch}` : location.pathname;
    if (`${location.pathname}${location.search}` !== target) {
      navigate(target, { replace: true });
    }
  }

  // 3. Keep the URL query string (?branch=...&sem=...&subject=...) synced with
  // the persisted academic selection whenever a study route opens without
  // explicit deep-link parameters, so reloads and shared links keep the exact
  // same branch, semester, and subject across all pages.
  useEffect(() => {
    if (!selectionReady || !SUBJECT_QUERY_ROUTES.has(pathname)) return;
    if (urlBranchId && urlSemNumber != null && urlSubjectId) return;
    if (!branchId && semester == null && !subject?.id) return;
    const params = new URLSearchParams(location.search);
    if (branchId) params.set("branch", String(branchId));
    if (semester != null) params.set("sem", String(semester));
    if (subject?.id) params.set("subject", String(subject.id));
    const nextSearch = params.toString();
    const target = nextSearch ? `${location.pathname}?${nextSearch}` : location.pathname;
    if (`${location.pathname}${location.search}` !== target) {
      navigate(target, { replace: true });
    }
  }, [
    branchId,
    location.pathname,
    location.search,
    navigate,
    pathname,
    selectionReady,
    semester,
    subject?.id,
    urlBranchId,
    urlSemNumber,
    urlSubjectId,
  ]);

  const fetchOptions = useCallback(
    async (search) => {
      if (!branchId || semester == null) return [];
      try {
        const results = await fetchSubjectOptions({ branchId, programId, semester, search }).unwrap();
        setLoadError("");
        setKnownSchemes((prev) => {
          const names = new Set(prev);
          for (const option of results) for (const name of option.scheme_names ?? []) names.add(name);
          return [...names].sort((a, b) => shortSchemeName(a).localeCompare(shortSchemeName(b)));
        });
        return schemeFilter
          ? results.filter((option) => (option.scheme_names ?? []).includes(schemeFilter))
          : results;
      } catch (err) {
        console.error("Failed to load subjects", err);
        setLoadError(err?.message || "Couldn't load subjects. Please try again.");
        return [];
      }
    },
    [branchId, fetchSubjectOptions, programId, schemeFilter, semester],
  );

  function applyBranchChange(nextBranchId) {
    // Let the default semester + featured subject auto-select for the new
    // branch, exactly like a cold visit. The one-time URL branch hydration is
    // pinned to the previous value, so it no longer overrides this choice.
    manualChangeRef.current = false;
    setBranchId(nextBranchId);
    if (isGuest) {
      setProgramId(PUBLIC_VTU_PROGRAM_ID);
      setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    }
    syncSubjectUrl(nextBranchId, null, null);
    onChange?.(null);
  }

  function handleSemesterChange(option) {
    manualChangeRef.current = true;
    const nextSemester = option?.value != null ? Number(option.value) : null;
    if (semester !== nextSemester) setSubject(null);
    setSemester(nextSemester);
    syncSubjectUrl(branchId, nextSemester, semester === nextSemester ? subject : null);
    onChange?.(nextSemester == null ? null : subject);
    if (nextSemester != null) setSubjectFocusSignal((count) => count + 1);
  }

  function handleChange(nextSubject) {
    manualChangeRef.current = false;
    setSubject(nextSubject ?? null);
    const resolvedSem = nextSubject?.semester != null ? Number(nextSubject.semester) : semester;
    if (nextSubject?.semester != null) setSemester(resolvedSem);
    syncSubjectUrl(branchId, resolvedSem, nextSubject ?? null);
    onChange?.(nextSubject ?? null);
  }

  const branchDisabled = branchesLoading || branchesError || branchOptions.length === 0;
  const semesterDisplayValue = semester != null ? `Semester ${semester}` : "";
  const semesterDisabled = !branchId || semesterOptions.length === 0;
  const subjectDisabled = semester == null;
  const subjectPlaceholder = subjectDisabled ? "Pick a semester first" : "Search or pick a subject…";

  function renderBranchField({ fieldClassName = "", inputClassName = "", hideLabel = false } = {}) {
    return (
      <label className={`subject-picker__branch-field ${fieldClassName}`}>
        <span className={hideLabel ? "subject-picker__sr-only" : undefined}>Branch</span>
        <SearchableSelect
          displayValue={branchLabel}
          onChange={(option) => applyBranchChange(option?.value || null)}
          options={branchOptions.map((branch) => ({
            value: String(branch.id),
            label: `${branch.name}${branch.code ? ` (${branch.code})` : ""}`,
          }))}
          getOptionKey={(option) => option.value}
          getOptionLabel={(option) => option.label}
          placeholder={branchesLoading ? "Loading branches…" : branchesError ? "Branches unavailable" : "Search branches…"}
          disabled={branchDisabled}
          selectionAsPlaceholder
          emptyListMessage="No branch matches."
          className={inputClassName}
        />
      </label>
    );
  }

  function renderSemesterField({ fieldClassName = "", inputClassName = "" } = {}) {
    return (
      <div className={fieldClassName}>
        <SearchableSelect
          displayValue={semesterDisplayValue}
          onChange={handleSemesterChange}
          fetchOptions={fetchSemesterOptions}
          getOptionKey={(option) => option.value}
          getOptionLabel={semesterOptionLabel}
          placeholder="Semester"
          disabled={semesterDisabled}
          selectionAsPlaceholder
          emptyListMessage="No semesters available."
          className={inputClassName}
        />
      </div>
    );
  }

  const schemeControl = semester != null && knownSchemes.length > 1 ? (
    <SchemeChips
      className="mt-2"
      value={schemeFilter}
      onChange={(next) => {
        setSchemeFilter(next);
        if (subject) handleChange(null);
      }}
      options={knownSchemes.map((name) => ({ value: name, label: shortSchemeName(name) }))}
    />
  ) : null;

  return (
    <div className={className}>
      {bar ? (
        <div className="global-filter-bar__subject-card">
          <span className="global-filter-bar__subject-label">
            <span className="global-filter-bar__subject-icon"><BookIcon /></span>
            Subject
          </span>
          <div className="global-filter-bar__subject-cascade">
            {renderBranchField({ hideLabel: true, inputClassName: "global-filter-bar__subject-input" })}
            {renderSemesterField({
              fieldClassName: "global-filter-bar__semester-field",
              inputClassName: "global-filter-bar__subject-input",
            })}
            <SearchableSelect
              displayValue={subjectLabel(subject)}
              onChange={handleChange}
              fetchOptions={fetchOptions}
              getOptionKey={(option) => option.id}
              getOptionLabel={subjectLabel}
              getOptionDescription={subjectDescription}
              renderOption={renderSubjectOption}
              placeholder={subjectPlaceholder}
              disabled={subjectDisabled}
              openSignal={subjectFocusSignal}
              selectionAsPlaceholder
              className="global-filter-bar__subject-input"
            />
          </div>
        </div>
      ) : compact ? (
        <div className="subject-picker__compact">
          {renderBranchField({ hideLabel: true })}
          {renderSemesterField({ fieldClassName: "global-filter-bar__semester-field" })}
          {schemeControl ? <div className="subject-picker__compact-schemes">{schemeControl}</div> : null}
          <div className="subject-picker__subject-field">
            <SearchableSelect
              displayValue={subjectLabel(subject)}
              onChange={handleChange}
              fetchOptions={fetchOptions}
              getOptionKey={(option) => option.id}
              getOptionLabel={subjectLabel}
              getOptionDescription={subjectDescription}
              renderOption={renderSubjectOption}
              placeholder={subjectPlaceholder}
              disabled={subjectDisabled}
              openSignal={subjectFocusSignal}
              selectionAsPlaceholder
            />
          </div>
        </div>
      ) : (
        <div>
          {renderBranchField()}
          <label className={`${FORM_LABEL} mt-3 block`}>
            Semester
            {renderSemesterField({ fieldClassName: "mt-1" })}
          </label>
          {schemeControl ? (
            <div className="mt-3">
              <span className={`${FORM_LABEL} block`}>Scheme</span>
              {schemeControl}
            </div>
          ) : null}
          <label className={`${FORM_LABEL} mt-3 block`}>
            Subject
            <SearchableSelect
              displayValue={subjectLabel(subject)}
              onChange={handleChange}
              fetchOptions={fetchOptions}
              getOptionKey={(option) => option.id}
              getOptionLabel={subjectLabel}
              getOptionDescription={subjectDescription}
              renderOption={renderSubjectOption}
              placeholder={subjectPlaceholder}
              disabled={subjectDisabled}
              openSignal={subjectFocusSignal}
              selectionAsPlaceholder
              className="mt-1"
            />
          </label>
        </div>
      )}

      {!branchId && !branchesError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Choose a branch to see its subjects.
        </p>
      )}
      {branchesError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Couldn&apos;t load branches. Please try again.
        </p>
      )}
      {branchId && semesterError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Couldn&apos;t load semesters. Please try again.
        </p>
      )}
      {branchId && !semesterError && loadError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>{loadError}</p>
      )}
      {branchLabel && isGuest ? <span className="subject-picker__sr-only">Browsing {branchLabel}</span> : null}
    </div>
  );
}
