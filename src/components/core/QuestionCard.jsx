import { useState } from "react";
import BookmarkButton from "./BookmarkButton";
import { useGetQuestionAppearancesQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS } from "../../styles/ui";

function difficultyVariant(difficulty) {
  if (difficulty === "Easy") return "green";
  if (difficulty === "Hard") return "red";
  if (difficulty === "Medium") return "amber";
  return "neutral";
}

// Reusable question row shared by Most Appeared Questions, Predicted
// Questions, the paper viewer, and Bookmarks. `extraBadges` lets each
// page attach page-specific context (e.g. a prediction score chip)
// without this component needing to know about every caller.
export default function QuestionCard({ question, rank, extraBadges, showBookmark = true }) {
  const [expanded, setExpanded] = useState(false);
  const { data: appearanceData, isFetching } = useGetQuestionAppearancesQuery(question.id, {
    skip: !expanded,
  });

  const canExpand = (question.occurrence_count ?? 1) > 1;

  return (
    <div className="flex items-start gap-3 border-b border-slate-100 py-4 last:border-0">
      {rank != null && (
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">
          {rank}
        </span>
      )}

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{question.question_text}</p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {question.topic_name && (
            <span className={`${BADGE} ${BADGE_VARIANTS.blue}`}>{question.topic_name}</span>
          )}
          {question.marks != null && (
            <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>{question.marks} marks</span>
          )}
          {question.difficulty && (
            <span className={`${BADGE} ${BADGE_VARIANTS[difficultyVariant(question.difficulty)]}`}>
              {question.difficulty}
            </span>
          )}
          {question.occurrence_count != null && (
            <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>Appeared {question.occurrence_count}×</span>
          )}
          {extraBadges}
        </div>

        {canExpand && (
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="mt-2 text-xs font-semibold text-blue-600 hover:underline"
          >
            {expanded ? "Hide wording history" : "See how this was worded each time"}
          </button>
        )}

        {expanded && (
          <div className="mt-2 space-y-1.5 rounded-xl bg-slate-50 p-3">
            {isFetching && <p className="text-xs text-slate-500">Loading…</p>}
            {!isFetching && (appearanceData?.appearances ?? []).length === 0 && (
              <p className="text-xs text-slate-500">No paper-level wording recorded yet.</p>
            )}
            {!isFetching &&
              (appearanceData?.appearances ?? []).map((appearance, index) => (
                <p key={`${appearance.paper_id}-${index}`} className="text-xs text-slate-600">
                  {appearance.text || question.question_text}
                  {appearance.similarity_score != null && (
                    <span className="ml-1 text-slate-400">
                      ({Math.round(appearance.similarity_score * 100)}% match)
                    </span>
                  )}
                </p>
              ))}
          </div>
        )}
      </div>

      {showBookmark && <BookmarkButton questionId={question.id} />}
    </div>
  );
}
