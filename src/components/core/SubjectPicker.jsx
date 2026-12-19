import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useGetSubjectSemesterOptionsQuery, useLazyGetSubjectOptionsQuery } from "../../store/contentApi";
import SchemeChips from "./SchemeChips";
import SearchableSelect from "./SearchableSelect";
import { BANNER_ERROR, FORM_LABEL } from "../../styles/ui";
import "../../styles/core/SubjectPicker.scss";

// Students recognize subjects by name, not by their internal code
// (e.g. "BE-CN") — so the real name is the primary label shown both in
// the dropdown list and as the committed selection, with the code as a
// secondary hint (only when it actually differs from the name).
function subjectLabel(subject) {
  return subject?.full_name?.trim() || subject?.canonical_name?.trim() || "";
}

function subjectDescription(subject) {
  const code = subject?.canonical_name?.trim();
  const name = subject?.full_name?.trim();
  const schemes = (subject?.scheme_names ?? []).map(shortSchemeName).filter(Boolean).join(", ");
  return [code && name && code !== name ? code : "", schemes].filter(Boolean).join(" · ");
}

// "2022 Scheme" → "2022", so students can tell two schemes' papers apart.
export function shortSchemeName(name) {
  const match = String(name ?? "").match(/(\d{4})/);
  return match ? match[1] : String(name ?? "").replace(/\s*Scheme\s*$/i, "");
}

// Picking any semester shows both semesters of that academic year
// (1&2, 3&4, 5&6, 7&8) — get_subject_options widens the list to the pair.
function semesterYearLabel(value) {
  const lo = Math.floor((Number(value) - 1) / 2) * 2 + 1;
  return `Semester ${lo} & ${lo + 1}`;
}

function semesterOptionLabel(option) {
  return semesterYearLabel(option.value);
}

function BookIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  );
}

// Shared subject-selection control used at the top of every analytics
// page: pick a semester first (only semesters that actually have
// subjects are listed), then search/pick a subject within it — the
// same folder subject_code can legitimately mean a different subject
// per semester (e.g. "DBMS" in 4th vs 6th sem), so narrowing by
// semester first keeps the subject list short and unambiguous instead
// of dumping every subject in the branch into one search box. Both
// steps use the exact same SearchableSelect control (not a native
// <select>) so they read as one consistent picker rather than two
// different-looking inputs bolted together.
//
// Both the semester step and the subject itself live in
// SelectedSubjectContext rather than local state, so picking them on
// one page persists when navigating to any other page that renders
// this picker. `onChange` is optional — only pages that need to reset
// their own local state (e.g. an expanded accordion row) when the
// subject changes have to pass it. `compact` drops the "Subject"
// label-above layout in favor of a shorter, bare input suitable for
// sitting inline in a single-line filter bar next to other dropdowns.
// `bar` is the global filter strip: labelled card at 40% width with
// premium styling (see GlobalFilterBar.scss).
export default function SubjectPicker({ onChange, className = "", compact = false, bar = false }) {
  const { profile } = useAuth();
  const { subject, setSubject, semester, setSemester } = useSelectedSubject();
  const [loadError, setLoadError] = useState("");
  const [schemeFilter, setSchemeFilter] = useState("");
  const [knownSchemes, setKnownSchemes] = useState([]);
  const [subjectFocusSignal, setSubjectFocusSignal] = useState(0);

  const { data: semesterOptions = [], error: semesterError } = useGetSubjectSemesterOptionsQuery(
    { branchId: profile?.branch_id, programId: profile?.program_id },
    { skip: !profile?.branch_id },
  );

  // One option per academic year (1&2, 3&4, ...): the RPC returns every semester
  // (1, 2, 3, ...) which would otherwise repeat the same year label twice.
  const semesterOptionObjects = useMemo(() => {
    const seen = new Set();
    const options = [];
    for (const sem of semesterOptions) {
      const lo = Math.floor((Number(sem) - 1) / 2) * 2 + 1;
      if (seen.has(lo)) continue;
      seen.add(lo);
      options.push({ value: lo });
    }
    return options;
  }, [semesterOptions]);

  const fetchSemesterOptions = useCallback(
    async (search) => {
      const trimmed = search.trim();
      if (!trimmed) return semesterOptionObjects;
      return semesterOptionObjects.filter((option) => String(option.value).includes(trimmed));
    },
    [semesterOptionObjects],
  );

  // Scheme chips belong to the current academic year: reset them when the
  // semester or branch changes so a scheme seen elsewhere can't linger.
  useEffect(() => {
    setSchemeFilter("");
    setKnownSchemes([]);
  }, [semester, profile?.branch_id, profile?.program_id]);

  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();

  const fetchOptions = useCallback(
    async (search) => {
      if (!profile?.branch_id || semester == null) return [];
      try {
        const results = await fetchSubjectOptions({
          branchId: profile.branch_id,
          programId: profile.program_id,
          semester,
          search,
        }).unwrap();
        setLoadError("");
        setKnownSchemes((prev) => {
          const names = new Set(prev);
          for (const subject of results) for (const n of subject.scheme_names ?? []) names.add(n);
          return [...names].sort((a, b) => shortSchemeName(a).localeCompare(shortSchemeName(b)));
        });
        return schemeFilter ? results.filter((subject) => (subject.scheme_names ?? []).includes(schemeFilter)) : results;
      } catch (err) {
        // Surface the real reason (e.g. a permission error) instead of
        // silently showing an empty list — that's indistinguishable
        // from "no subjects exist" otherwise.
        console.error("Failed to load subjects", err);
        setLoadError(err?.message || "Couldn't load subjects. Please try again.");
        return [];
      }
    },
    [fetchSubjectOptions, profile, semester, schemeFilter],
  );

  function handleSemesterChange(option) {
    const nextSemester = option?.value != null ? Number(option.value) : null;
    setSemester(nextSemester);
    // A subject picked under a different semester step no longer applies.
    if (subject && Number(subject.semester) !== nextSemester) {
      setSubject(null);
      onChange?.(null);
    }
    if (nextSemester != null) {
      setSubjectFocusSignal((count) => count + 1);
    }
  }

  function handleChange(nextSubject) {
    setSubject(nextSubject ?? null);
    if (nextSubject && nextSubject.semester != null) {
      setSemester(Number(nextSubject.semester));
    }
    onChange?.(nextSubject ?? null);
  }

  const semesterDisplayValue = semester != null ? semesterYearLabel(semester) : "";
  const semesterDisabled = !profile?.branch_id || semesterOptions.length === 0;
  const subjectDisabled = semester == null;
  const subjectPlaceholder = subjectDisabled ? "Pick a semester first" : "Search or pick a subject…";

  function SemesterField({ fieldClassName = "", inputClassName = "" }) {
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

  return (
    <div className={className}>
      {bar ? (
        <div className="global-filter-bar__subject-card">
          <span className="global-filter-bar__subject-label">
            <span className="global-filter-bar__subject-icon">
              <BookIcon />
            </span>
            Subject
          </span>
          <div className="global-filter-bar__subject-cascade">
            <SemesterField
              fieldClassName="global-filter-bar__semester-field"
              inputClassName="global-filter-bar__subject-input"
            />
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
          <SemesterField fieldClassName="global-filter-bar__semester-field" />
          {semester != null && knownSchemes.length > 1 && (
            <SchemeChips
              className="mt-2"
              value={schemeFilter}
              onChange={(next) => { setSchemeFilter(next); if (subject) handleChange(null); }}
              options={knownSchemes.map((name) => ({ value: name, label: shortSchemeName(name) }))}
            />
          )}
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
          <label className={`${FORM_LABEL} block`}>
            Semester
            <SemesterField fieldClassName="mt-1" />
          </label>
          {semester != null && knownSchemes.length > 1 && (
            <div className="mt-3">
              <span className={`${FORM_LABEL} block`}>Scheme</span>
              <SchemeChips
                className="mt-1"
                value={schemeFilter}
                onChange={(next) => { setSchemeFilter(next); if (subject) handleChange(null); }}
                options={knownSchemes.map((name) => ({ value: name, label: shortSchemeName(name) }))}
              />
            </div>
          )}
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

      {!profile?.branch_id && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Your branch isn&apos;t set yet — update it from &quot;My details&quot; to see your subjects.
        </p>
      )}
      {profile?.branch_id && semesterError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Couldn&apos;t load semesters. Please try again.
        </p>
      )}
      {profile?.branch_id && !semesterError && loadError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>{loadError}</p>
      )}
    </div>
  );
}
