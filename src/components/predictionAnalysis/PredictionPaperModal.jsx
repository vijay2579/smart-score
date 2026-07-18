import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { groupPaperQuestions } from "../../utils/paperQuestions";
import { formatPaperLabel } from "../../utils/examVariant";
import { resolveQuestionPaperPdfUrl } from "../../utils/questionPaperUrl";
import { getLatestExamRepeatHits, resolveExamMaxMarks } from "../../utils/predictionAnalysis";
import Loader from "../core/Loader";
import QuestionCard from "../core/QuestionCard";
import { useGetPaperQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function HitChips({ hit }) {
  if (!hit) return null;
  const tierLabel = hit.study_tier ? `Top ${hit.study_tier}` : "Repeat";

  return (
    <div className="pred-paper-modal-row__chips" aria-label={`${tierLabel} · ${hit.prior_appearance_count}× prior`}>
      <span
        className={`pred-hit-chip${
          hit.study_tier ? ` pred-hit-chip--tier-${hit.study_tier}` : " pred-hit-chip--neutral"
        }`}
      >
        {tierLabel}
      </span>
      <span className="pred-hit-chip pred-hit-chip--count">{hit.prior_appearance_count}×</span>
    </div>
  );
}

export default function PredictionPaperModal({ open, onClose, analysis, subjectId, subject, examLabel }) {
  const { profile } = useAuth();
  const latestPaperId = analysis?.latest_paper?.id;

  const hitQuestions = useMemo(() => getLatestExamRepeatHits(analysis), [analysis]);
  const hitById = useMemo(
    () => new Map(hitQuestions.map((row) => [String(row.id), row])),
    [hitQuestions],
  );

  const { data: papers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !open || !subjectId,
  });
  const { data: paperQuestions = [], isFetching: questionsLoading } = useGetPaperQuestionsQuery(
    latestPaperId,
    { skip: !open || !latestPaperId },
  );

  const latestPaper = useMemo(
    () => papers.find((paper) => paper.id === latestPaperId) ?? analysis?.latest_paper ?? null,
    [papers, latestPaperId, analysis?.latest_paper],
  );

  const groups = useMemo(() => groupPaperQuestions(paperQuestions), [paperQuestions]);
  const allItems = useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const pdfUrl = resolveQuestionPaperPdfUrl(latestPaper);

  const programLine = [profile?.program?.name, profile?.branch?.name].filter(Boolean).join(" — ");
  const universityName = profile?.university?.short_name || profile?.university?.name;
  const paperTitle = examLabel || formatPaperLabel(latestPaper);
  const maxMarks =
    resolveExamMaxMarks(analysis?.latest_exam?.total_marks ?? 0)
    || paperQuestions.reduce((sum, row) => sum + Number(row.question?.marks ?? 0), 0)
    || 100;

  const isLoading = papersLoading || questionsLoading;

  useEffect(() => {
    if (!open) return undefined;

    document.body.classList.add("pred-paper-modal-open");
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.classList.remove("pred-paper-modal-open");
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="pred-paper-modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="pred-paper-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="pred-paper-modal-title">
        <header className="pred-paper-modal__header">
          <div className="pred-paper-modal__header-text">
            <h2 id="pred-paper-modal-title" className="pred-paper-modal__title">
              {paperTitle}
            </h2>
            <p className="pred-paper-modal__subtitle">
              VTU-style paper · {hitQuestions.length} repeat hit{hitQuestions.length === 1 ? "" : "s"} marked with chips
            </p>
          </div>
          <button type="button" className="pred-paper-modal__close" onClick={onClose} aria-label="Close paper">
            <CloseIcon className="h-4.5 w-4.5" />
          </button>
        </header>

        <div className="pred-paper-modal__body">
          {isLoading && (
            <div className="pred-paper-modal__loading">
              <Loader label="Loading paper…" />
            </div>
          )}

          {!isLoading && allItems.length === 0 && (
            <p className="pred-paper-modal__empty">No questions recorded for this paper yet.</p>
          )}

          {!isLoading && allItems.length > 0 && (
            <div className="pred-paper-modal__sheet overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 bg-slate-50/60 px-6 py-5 font-serif">
                <div className="text-center">
                  {universityName && (
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{universityName}</p>
                  )}
                  <h3 className="mt-1 text-lg font-bold text-slate-900">
                    {subject?.full_name || subject?.canonical_name || "Subject"}
                  </h3>
                  {programLine && <p className="mt-0.5 text-xs text-slate-500">{programLine}</p>}
                  {paperTitle && <p className="mt-0.5 text-xs text-slate-500">{paperTitle}</p>}
                </div>

                <div className="mt-3 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Time: 3 Hrs</span>
                  <span>Max. Marks: {maxMarks}</span>
                </div>
              </div>

              <div className="px-6 pb-4">
                {allItems.map(({ appearance, rank, groupLabel, subLabel, hideDivider }) => {
                  const questionId = appearance.question?.id;
                  const hit = questionId ? hitById.get(String(questionId)) : null;

                  return (
                    <div
                      key={appearance.id}
                      className={`pred-paper-modal-row${hit ? " pred-paper-modal-row--has-hit" : ""}`}
                    >
                      <HitChips hit={hit} />
                      <QuestionCard
                        paperStyle
                        rank={rank}
                        groupLabel={groupLabel}
                        subLabel={subLabel}
                        hideDivider={hideDivider}
                        question={{
                          id: appearance.question?.id,
                          question_text:
                            appearance.question_text || appearance.question?.question_text || "—",
                          content: appearance.content,
                          marks: appearance.question?.marks,
                          difficulty: appearance.question?.difficulty,
                          topic_name: appearance.question?.topic?.name ?? hit?.topic_name,
                        }}
                        showBookmark={false}
                        pdfUrl={pdfUrl}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
