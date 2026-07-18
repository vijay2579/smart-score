import { useCallback } from "react";
import { useGetPapersForSubjectQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import UnlockSubjectButton from "./UnlockSubjectButton";
import { examVariantLabel, formatPaperLabel } from "../../utils/examVariant";
import { FORM_LABEL } from "../../styles/ui";

const paperLabel = formatPaperLabel;

function paperDescription(paper) {
  return paper.total_questions ? `${paper.total_questions} questions` : "";
}

// Searchable dropdown over every processed paper for a subject. Papers
// are few enough per subject to load upfront, so "searching" here is
// just a client-side filter over the already-loaded list. When `limit`
// is set (a locked subject's free preview), only the `limit` most
// recent papers are searchable at all — older papers don't show up in
// results even if their year/session matches the query. `compact` drops
// the label for a shorter inline input (filter bars). Pass `paper` from
// PaperArchiveContext so the committed session label stays in sync.
export default function PaperPicker({
  subjectId,
  paper,
  onChange,
  limit,
  className = "",
  compact = false,
  bar = false,
  focusRequest = 0,
  menuClassName = "",
}) {
  const { data: allPapers = [], isLoading: loadingPapers } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });

  const papers = limit ? allPapers.slice(0, limit) : allPapers;
  const isLimited = limit && allPapers.length > limit;
  const displayValue = paper ? paperLabel(paper) : "";
  const sessionDisabled = !subjectId || loadingPapers;
  const openSignal = focusRequest > 0 && !sessionDisabled ? focusRequest : 0;

  const fetchPaperOptions = useCallback(
    async (search) => {
      const trimmed = search.trim().toLowerCase();
      if (!trimmed) return papers;
      return papers.filter((p) => paperLabel(p).toLowerCase().includes(trimmed));
    },
    [papers],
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
      : loadingPapers
        ? "Loading sessions…"
        : papers.length === 0
          ? "No sessions available"
          : "Pick a session or search by year",
    selectionAsPlaceholder: true,
    disabled: sessionDisabled,
    openSignal,
    emptyListMessage: papers.length === 0 ? "No sessions found for this subject." : "No matching sessions.",
    menuClassName,
  };

  return (
    <div className={className}>
      {compact || bar ? (
        <SearchableSelect
          {...selectProps}
          className={bar ? "global-filter-bar__paper-input" : "!py-1.5 text-sm"}
        />
      ) : (
        <label className={`${FORM_LABEL} block`}>
          Paper
          <SearchableSelect {...selectProps} className="mt-1.5" />
        </label>
      )}

      {subjectId && !loadingPapers && allPapers.length === 0 && (
        <p className={`mt-2 text-sm text-slate-500 ${compact ? "text-xs" : ""}`}>
          No processed papers found for this subject yet.
        </p>
      )}
      {isLimited && (
        <p className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 ${compact ? "" : ""}`}>
          <span>Showing the {limit} most recent papers.</span>
          <UnlockSubjectButton className="app-btn--sm">
            Unlock the full archive
          </UnlockSubjectButton>
        </p>
      )}
    </div>
  );
}
