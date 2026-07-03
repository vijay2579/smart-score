import { useCallback, useState } from "react";
import { useGetPapersForSubjectQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import UnlockSubjectButton from "./UnlockSubjectButton";
import { FORM_LABEL, LINK_BUTTON } from "../../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

function paperDescription(paper) {
  return paper.total_questions ? `${paper.total_questions} questions` : "";
}

// Searchable dropdown over every processed paper for a subject. Papers
// are few enough per subject to load upfront, so "searching" here is
// just a client-side filter over the already-loaded list. When `limit`
// is set (a locked subject's free preview), only the `limit` most
// recent papers are searchable at all — older papers don't show up in
// results even if their year/session matches the query. `compact` drops
// the label for a shorter inline input (filter bars).
export default function PaperPicker({ subjectId, onChange, limit, className = "", compact = false, bar = false }) {
  const [selectedLabel, setSelectedLabel] = useState("");

  const { data: allPapers = [], isFetching: loadingPapers } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });

  const papers = limit ? allPapers.slice(0, limit) : allPapers;
  const isLimited = limit && allPapers.length > limit;

  const fetchPaperOptions = useCallback(
    async (search) => {
      const trimmed = search.trim().toLowerCase();
      if (!trimmed) return papers;
      return papers.filter((paper) => paperLabel(paper).toLowerCase().includes(trimmed));
    },
    [papers],
  );

  return (
    <div className={className}>
      {compact || bar ? (
        <SearchableSelect
          displayValue={selectedLabel}
          onChange={(paper) => {
            setSelectedLabel(paper ? paperLabel(paper) : "");
            onChange(paper ?? null);
          }}
          fetchOptions={fetchPaperOptions}
          getOptionKey={(paper) => paper.id}
          getOptionLabel={paperLabel}
          getOptionDescription={paperDescription}
          placeholder={
            !subjectId ? "Pick a subject first" : loadingPapers ? "Loading papers…" : "Search by year or session"
          }
          disabled={!subjectId || loadingPapers || papers.length === 0}
          className={bar ? "global-filter-bar__paper-input" : "!py-1.5 text-sm"}
        />
      ) : (
        <label className={`${FORM_LABEL} block`}>
          Paper
          <SearchableSelect
            displayValue={selectedLabel}
            onChange={(paper) => {
              setSelectedLabel(paper ? paperLabel(paper) : "");
              onChange(paper ?? null);
            }}
            fetchOptions={fetchPaperOptions}
            getOptionKey={(paper) => paper.id}
            getOptionLabel={paperLabel}
            getOptionDescription={paperDescription}
            placeholder={
              !subjectId ? "Pick a subject first" : loadingPapers ? "Loading papers…" : "Search by year or session"
            }
            disabled={!subjectId || loadingPapers || papers.length === 0}
            className="mt-1.5"
          />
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
          <UnlockSubjectButton className={`${LINK_BUTTON} text-xs disabled:cursor-not-allowed disabled:opacity-60`}>
            Unlock the full archive
          </UnlockSubjectButton>
        </p>
      )}
    </div>
  );
}
