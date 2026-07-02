import { useState } from "react";
import SubjectPicker from "../components/core/SubjectPicker";
import { useGetMostAskedKeywordsQuery } from "../store/contentApi";
import { CARD, EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

function sizeClass(rank) {
  if (rank < 5) return "text-lg font-bold";
  if (rank < 12) return "text-base font-semibold";
  return "text-sm font-medium";
}

export default function MostAskedKeywordsPage() {
  const [subject, setSubject] = useState(null);
  const { data: keywords = [], isFetching } = useGetMostAskedKeywordsQuery(subject?.id, {
    skip: !subject?.id,
  });

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker onChange={setSubject} />

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Pick a subject above to see its most asked keywords.</div>}
        {subject && isFetching && <div className={EMPTY_STATE}>Loading keywords…</div>}
        {subject && !isFetching && keywords.length === 0 && (
          <div className={EMPTY_STATE}>No keywords recorded for this subject yet.</div>
        )}
        {subject && !isFetching && keywords.length > 0 && (
          <div className={`${CARD} flex flex-wrap items-center gap-x-4 gap-y-3`}>
            {keywords.map((keyword, index) => (
              <span
                key={keyword.keyword}
                className={`${sizeClass(index)} text-slate-800`}
                title={`${keyword.questionCount} questions • ${keyword.totalAppearances} total appearances`}
              >
                {keyword.keyword}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
