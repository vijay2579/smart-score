import { useCallback, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useLazyGetSubjectOptionsQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import { BANNER_ERROR, FORM_LABEL } from "../../styles/ui";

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
  return code && name && code !== name ? code : "";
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
// page: a searchable dropdown over every subject in the student's
// branch (questions/topics are tracked at the subject level, so no
// semester/scheme scoping is needed here). The selection itself lives
// in SelectedSubjectContext rather than local state, so picking a
// subject on one page persists when navigating to any other page that
// renders this picker. `onChange` is optional — only pages that need
// to reset their own local state (e.g. an expanded accordion row) when
// the subject changes have to pass it. `compact` drops the "Subject"
// label-above layout in favor of a shorter, bare input suitable for
// sitting inline in a single-line filter bar next to other dropdowns.
// `bar` is the global filter strip: labelled card at 40% width with
// premium styling (see GlobalFilterBar.scss).
export default function SubjectPicker({ onChange, className = "", compact = false, bar = false }) {
  const { profile } = useAuth();
  const { subject, setSubject } = useSelectedSubject();
  const [loadError, setLoadError] = useState("");

  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();

  const fetchOptions = useCallback(
    async (search) => {
      if (!profile?.branch_id) return [];
      try {
        const results = await fetchSubjectOptions({
          branchId: profile.branch_id,
          programId: profile.program_id,
          search,
        }).unwrap();
        setLoadError("");
        return results;
      } catch (err) {
        // Surface the real reason (e.g. a permission error) instead of
        // silently showing an empty list — that's indistinguishable
        // from "no subjects exist" otherwise.
        console.error("Failed to load subjects", err);
        setLoadError(err?.message || "Couldn't load subjects. Please try again.");
        return [];
      }
    },
    [fetchSubjectOptions, profile],
  );

  function handleChange(nextSubject) {
    setSubject(nextSubject ?? null);
    onChange?.(nextSubject ?? null);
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
          <SearchableSelect
            displayValue={subjectLabel(subject)}
            onChange={handleChange}
            fetchOptions={fetchOptions}
            getOptionKey={(option) => option.id}
            getOptionLabel={subjectLabel}
            getOptionDescription={subjectDescription}
            placeholder="Search or pick a subject…"
            selectionAsPlaceholder
            className={bar ? "global-filter-bar__subject-input" : compact ? "" : "mt-1"}
          />
        </div>
      ) : compact ? (
        <SearchableSelect
          displayValue={subjectLabel(subject)}
          onChange={handleChange}
          fetchOptions={fetchOptions}
          getOptionKey={(option) => option.id}
          getOptionLabel={subjectLabel}
          getOptionDescription={subjectDescription}
          placeholder="Search subjects"
          selectionAsPlaceholder
        />
      ) : (
        <label className={`${FORM_LABEL} block`}>
          Subject
          <SearchableSelect
            displayValue={subjectLabel(subject)}
            onChange={handleChange}
            fetchOptions={fetchOptions}
            getOptionKey={(option) => option.id}
            getOptionLabel={subjectLabel}
            getOptionDescription={subjectDescription}
            placeholder="Search subjects by name"
            selectionAsPlaceholder
            className="mt-1"
          />
        </label>
      )}

      {!profile?.branch_id && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>
          Your branch isn&apos;t set yet — update it from &quot;My details&quot; to see your subjects.
        </p>
      )}
      {profile?.branch_id && loadError && (
        <p className={`${BANNER_ERROR} mt-2 ${compact ? "text-xs" : ""}`}>{loadError}</p>
      )}
    </div>
  );
}
