import { useCallback, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useSelectedSubject } from "../../hooks/useSelectedSubject";
import { useLazyGetSubjectOptionsQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import { BANNER_ERROR, FORM_LABEL } from "../../styles/ui";

function subjectLabel(subject) {
  return subject?.canonical_name ?? "";
}

function subjectDescription(subject) {
  return subject?.full_name ?? "";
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
// sitting inline in a single-line filter bar next to other dropdowns
// (e.g. Most Appeared Questions) — every other caller keeps the
// default, labeled rendering.
export default function SubjectPicker({ onChange, className = "", compact = false }) {
  const { profile } = useAuth();
  const { subject, setSubject } = useSelectedSubject();
  const [loadError, setLoadError] = useState("");

  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();

  const fetchOptions = useCallback(
    async (search) => {
      if (!profile?.branch_id) return [];
      try {
        const results = await fetchSubjectOptions({ branchId: profile.branch_id, search }).unwrap();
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
      {compact ? (
        <SearchableSelect
          displayValue={subjectLabel(subject)}
          onChange={handleChange}
          fetchOptions={fetchOptions}
          getOptionKey={(option) => option.id}
          getOptionLabel={subjectLabel}
          getOptionDescription={subjectDescription}
          placeholder="Search subjects"
          className="!py-1.5 text-sm"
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
            className="mt-1.5"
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
