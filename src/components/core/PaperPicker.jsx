import { useCallback, useState } from "react";
import { useGetPapersForSubjectQuery } from "../../store/contentApi";
import SearchableSelect from "./SearchableSelect";
import { FORM_LABEL } from "../../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

function paperDescription(paper) {
  return paper.total_questions ? `${paper.total_questions} questions` : "";
}

// Searchable dropdown over every processed paper for a subject. Papers
// are few enough per subject to load upfront, so "searching" here is
// just a client-side filter over the already-loaded list.
export default function PaperPicker({ subjectId, onChange, className = "" }) {
  const [selectedLabel, setSelectedLabel] = useState("");

  const { data: papers = [], isFetching: loadingPapers } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });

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
          placeholder={!subjectId ? "Pick a subject first" : loadingPapers ? "Loading papers…" : "Search by year or session"}
          disabled={!subjectId || loadingPapers || papers.length === 0}
          className="mt-1.5"
        />
      </label>

      {subjectId && !loadingPapers && papers.length === 0 && (
        <p className="mt-2 text-sm text-slate-500">No processed papers found for this subject yet.</p>
      )}
    </div>
  );
}
