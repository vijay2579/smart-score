import { useCallback } from "react";
import { useGetPapersForSubjectQuery } from "../../store/contentApi";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import SearchableSelect from "./SearchableSelect";
import FilterLockOverlay from "./FilterLockOverlay";
import { examVariantLabel, formatPaperLabel } from "../../utils/examVariant";
import { FORM_LABEL } from "../../styles/ui";
import "../../styles/core/PaperPicker.scss";

const paperLabel = formatPaperLabel;

function paperDescription(paper) {
  return paper.total_questions ? `${paper.total_questions} questions` : "";
}

// Searchable dropdown over every processed paper for a subject. When
// `locked`, no sessions are listed and the field is covered by the same
// lock overlay used on question filters. Pass `paper` from
// PaperArchiveContext so the committed session label stays in sync.
export default function PaperPicker({
  subjectId,
  paper,
  onChange,
  locked = false,
  className = "",
  compact = false,
  bar = false,
  focusRequest = 0,
  menuClassName = "",
  /** Optional override list (e.g. only the last previous-sem paper). */
  papers: papersOverride = null,
  clearable = true,
  emptyMessage = "No processed papers found for this subject yet.",
  placeholderWhenReady = "Pick a session or search by year",
}) {
  const { subject } = useSelectedSubject();
  const { data: allPapers = [], isLoading: loadingPapers, isError: papersError } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId || locked || papersOverride != null,
  });

  const sourcePapers = papersOverride ?? allPapers;
  const papers = locked ? [] : sourcePapers;
  const displayValue = locked ? "" : paper ? paperLabel(paper) : "";
  const sessionDisabled = !subjectId || (papersOverride == null && loadingPapers) || locked;
  const openSignal = focusRequest > 0 && !sessionDisabled ? focusRequest : 0;

  const fetchPaperOptions = useCallback(
    async (search) => {
      if (locked) return [];
      const trimmed = search.trim().toLowerCase();
      if (!trimmed) return papers;
      return papers.filter((p) => paperLabel(p).toLowerCase().includes(trimmed));
    },
    [locked, papers],
  );

  const selectProps = {
    displayValue,
    onChange: (next) => onChange(next ?? null),
    fetchOptions: fetchPaperOptions,
    getOptionKey: (p) => p.id,
    getOptionLabel: paperLabel,
    getOptionDescription: paperDescription,
    renderOption: (p) => (
      <div className="searchable-select__paper-option">
        <span className="searchable-select__paper-session">{p.session}</span>
        <span className="searchable-select__paper-year">{p.year}</span>
        {examVariantLabel(p.exam_variant) && (
          <span className="searchable-select__paper-variant">{examVariantLabel(p.exam_variant)}</span>
        )}
        {p.total_questions ? (
          <span className="searchable-select__paper-count">{p.total_questions} questions</span>
        ) : null}
      </div>
    ),
    placeholder: !subjectId
      ? "Pick a subject first"
      : locked
        ? "Unlock to browse sessions"
        : papersOverride == null && loadingPapers
          ? "Loading sessions…"
          : papers.length === 0
            ? "No sessions available"
            : placeholderWhenReady,
    selectionAsPlaceholder: true,
    clearable,
    disabled: sessionDisabled,
    openSignal,
    emptyListMessage: locked
      ? "Unlock this subject to browse paper sessions."
      : papers.length === 0
        ? "No sessions found for this subject."
        : "No matching sessions.",
    menuClassName,
  };

  const sessionSelect = (
    <SearchableSelect
      {...selectProps}
      className={bar ? "global-filter-bar__paper-input" : compact ? "!py-1.5 text-sm" : "mt-1.5"}
    />
  );

  return (
    <div className={`paper-picker${locked ? " paper-picker--locked" : ""} ${className}`.trim()}>
      <div className="paper-picker__session-wrap">
        {compact || bar ? sessionSelect : (
          <label className={`${FORM_LABEL} block`}>
            Paper
            {sessionSelect}
          </label>
        )}

        {locked && subject ? (
          <FilterLockOverlay label="Unlock subject to browse paper archive" />
        ) : null}
      </div>

      {subjectId && !locked && papersError && papersOverride == null && (
        <p className="mt-2 text-sm text-rose-600" role="alert">Couldn't load paper sessions. Reopen the subject to retry.</p>
      )}

      {subjectId && !locked && !papersError && papersOverride == null && !loadingPapers && allPapers.length === 0 && (
        <p className={`mt-2 text-sm text-slate-500 ${compact ? "text-xs" : ""}`}>
          {emptyMessage}
        </p>
      )}
    </div>
  );
}
