import { useState } from "react";
import SubjectPicker from "../components/core/SubjectPicker";
import { useGetMostAskedTopicsQuery } from "../store/contentApi";
import { BADGE, BADGE_VARIANTS, CARD, EMPTY_STATE, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";

export default function MostAskedTopicsPage() {
  const [subject, setSubject] = useState(null);
  const { data: topics = [], isFetching } = useGetMostAskedTopicsQuery(subject?.id, {
    skip: !subject?.id,
  });

  const maxAppearances = topics[0]?.totalAppearances || 1;

  return (
    <div className={PAGE_CONTAINER}>
      <h1 className={PAGE_TITLE}>Most Asked Topics</h1>
      <p className={PAGE_SUBTITLE}>
        Topics ranked by total question appearances across every paper processed for this subject.
      </p>

      <SubjectPicker onChange={setSubject} className="mt-6" />

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Pick a subject above to see its most asked topics.</div>}
        {subject && isFetching && <div className={EMPTY_STATE}>Loading topics…</div>}
        {subject && !isFetching && topics.length === 0 && (
          <div className={EMPTY_STATE}>No topics found for this subject yet.</div>
        )}
        {subject && !isFetching && topics.length > 0 && (
          <div className={`${CARD} space-y-4`}>
            {topics.map((topic, index) => (
              <div key={topic.id} className="flex items-center gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-slate-900">{topic.name}</p>
                    <span className={`${BADGE} ${BADGE_VARIANTS.blue} shrink-0`}>
                      {topic.totalAppearances} appearances
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${Math.max(4, (topic.totalAppearances / maxAppearances) * 100)}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{topic.questionCount} distinct questions</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
