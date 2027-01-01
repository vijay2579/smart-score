import { useCallback, useEffect, useMemo, useState } from "react";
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
import { getDefaultBranchId } from "../../utils/publicVtuBrowse";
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

// Shared semester/subject control. Branch is intentionally part of this
// control rather than profile editing: visitors and signed-in students can
// browse the public VTU catalog without mutating account details.
export default function SubjectPicker({ onChange, className = "", compact = false, bar = false }) {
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
  const isGuest = !user;

  const {
    data: publicBranches = [],
    isFetching: branchesLoading,
    isError: branchesError,
  } = useGetPublicVtuBranchesQuery();

  const branchOptions = useMemo(
    () => publicBranches.filter((branch) => branch?.id),
    [publicBranches],
  );

  useEffect(() => {
    // Hydration owns the first academic values. Do not default a branch while
    // the provider is still restoring guest/account storage.
    if (!selectionReady || !branchOptions.length) return;
    if (!programId && isGuest) setProgramId(PUBLIC_VTU_PROGRAM_ID);
    if (!universityId && isGuest) setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    if (!branchOptions.some((branch) => String(branch.id) === String(branchId))) {
      setBranchId(getDefaultBranchId(branchOptions));
    }
  }, [branchId, branchOptions, isGuest, programId, selectionReady, setBranchId, setProgramId, setUniversityId, universityId]);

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
    setBranchId(nextBranchId);
    if (isGuest) {
      setProgramId(PUBLIC_VTU_PROGRAM_ID);
      setUniversityId(PUBLIC_VTU_UNIVERSITY_ID);
    }
    onChange?.(null);
  }

  function handleSemesterChange(option) {
    const nextSemester = option?.value != null ? Number(option.value) : null;
    if (semester !== nextSemester) setSubject(null);
    setSemester(nextSemester);
    onChange?.(nextSemester == null ? null : subject);
    if (nextSemester != null) setSubjectFocusSignal((count) => count + 1);
  }

  function handleChange(nextSubject) {
    setSubject(nextSubject ?? null);
    if (nextSubject?.semester != null) setSemester(Number(nextSubject.semester));
    onChange?.(nextSubject ?? null);
  }

  const branchDisabled = branchesLoading || branchesError || branchOptions.length === 0;
  const branchLabel = branchOptions.find((branch) => String(branch.id) === String(branchId))?.name ?? "";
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
