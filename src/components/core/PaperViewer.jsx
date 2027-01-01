import { useAuth } from "../../context/AuthContext";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useGetPaperQuestionsQuery } from "../../store/contentApi";
import { groupPaperQuestions } from "../../utils/paperQuestions";
import Loader from "./Loader";
import QuestionCard from "./QuestionCard";
import SubjectPaywall from "./SubjectPaywall";
import AdSenseSlot from "./AdSenseSlot";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import { formatPaperLabel } from "../../utils/examVariant";
import { EMPTY_STATE } from "../../styles/ui";

const paperLabel = formatPaperLabel;

// Renders every question extracted from a specific paper, laid out to
// read like the real thing it was pulled from: a centered header
// (university/program/branch, subject, the session it's from) above
// each full question under its real, as-extracted number — lettered
// sub-parts (1a, 1b, ...) collapsed back under one heading — rather
// than a plain dashboard-style list.
export default function PaperViewer({ paperId, paper, subject }) {
  const { profile } = useAuth();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const { freeQuestionsPerSection } = usePaywallSettings();
  const { data: appearances = [], isFetching: loadingQuestions, isError: questionsError, refetch: refetchQuestions } = useGetPaperQuestionsQuery(paperId, {
    skip: !paperId,
  });

  if (loadingQuestions) {
    return (
      <div className={`${EMPTY_STATE} flex items-center justify-center`}>
        <Loader label="Loading paper…" />
      </div>
    );
  }
  if (questionsError) {
    return (
      <div className={EMPTY_STATE} role="alert">
        Couldn't load this paper's questions.
        <button type="button" onClick={() => refetchQuestions()} className="mt-3 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Try again
        </button>
      </div>
    );
  }
  if (appearances.length === 0) return <div className={EMPTY_STATE}>No questions recorded for this paper yet.</div>;

  const programLine = [profile?.program?.name, profile?.branch?.name].filter(Boolean).join(" — ");
  const groups = groupPaperQuestions(appearances);
  const allItems = groups.flatMap((group) => group.items);
  const visibleItems = hasAccess ? allItems : allItems.slice(0, freeQuestionsPerSection);
  const isLocked = isPaidSubject && !hasAccess;
  const showPaywall = isLocked && allItems.length > 0;
  const paperPdfUrl = hasAccess ? resolveQuestionPaperPdfUrl(paper) : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-5 font-serif">
        <div className="text-center">
          <h2 className="mt-1 text-lg font-bold text-slate-900">
            {subject?.full_name || subject?.canonical_name}
          </h2>
          {programLine && <p className="mt-0.5 text-xs text-slate-500">{programLine}</p>}
          {paperLabel(paper) && <p className="mt-0.5 text-xs text-slate-500">{paperLabel(paper)}</p>}
        </div>

        <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-600">
          <span>Time: 3 Hrs</span>
          <span>Max. Marks: 100</span>
        </div>
      </div>

      <div className="px-6 pb-2">
        {visibleItems.map(({ appearance, rank, groupLabel, subLabel, hideDivider }, index) => (
          <div key={appearance.id}>
            <QuestionCard
              paperStyle
              rank={rank}
              groupLabel={groupLabel}
              subLabel={subLabel}
              hideDivider={hideDivider}
              question={{
                id: appearance.question?.id,
                question_text: appearance.question_text || appearance.question?.question_text || "—",
                content: appearance.content,
                marks: appearance.question?.marks,
                difficulty: appearance.question?.difficulty,
                topic_name: appearance.question?.topic?.name,
              }}
              showBookmark={Boolean(appearance.question?.id)}
              pdfUrl={paperPdfUrl}
            />
            {index === 4 && visibleItems.length >= 8 ? (
              <AdSenseSlot
                placement="infeed"
                slotOrder={2}
                contextKey={`paper-mid:${paperId}`}
              />
            ) : null}
          </div>
        ))}

        {showPaywall && (
          <SubjectPaywall subject={subject} pricing={pricing} variant="preview" className="my-4" />
        )}
      </div>
    </div>
  );
}
