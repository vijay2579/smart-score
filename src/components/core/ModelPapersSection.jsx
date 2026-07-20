import { useEffect, useMemo, useRef, useState } from "react";
import AiProcessingStatus from "./AiProcessingStatus";
import PredictedExamPaperProofSection from "./PredictedExamPaperProofSection";
import PredictedExamNextSection from "./PredictedExamNextSection";
import ReportQuestionList from "../report/ReportQuestionList";
import {
  useGenerateModelPapersMutation,
  useGetCachedModelPapersQuery,
  useGetPapersForSubjectQuery,
} from "../../store/contentApi";
import {
  buildPredictedExamInsufficientDataMessage,
  hasEnoughDataForPredictedExam,
} from "../../utils/predictedExamPaper";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/core/ModelPapersSection.scss";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";
import "../../styles/component/PredictedExamPaperIntro.scss";

const PAPER_NUMBER = 1;
const POLL_INTERVAL_MS = 4000;

const BUILDING_LABELS = {
  checking: "Checking your past papers…",
  building: "AI is processing to get your results",
  refreshing: "AI is refreshing your results",
};

function errorMessage(err) {
  return err?.data?.error || err?.message || err?.error || "Couldn't generate the predicted exam paper. Please try again.";
}

function normalizeCachedQuestions(paper, subjectId) {
  const rows = paper?.questions_json?.questions;
  if (!Array.isArray(rows)) return [];
  return rows.map((question) => ({
    id: question.id,
    subject_id: subjectId,
    question_text: question.question_text ?? "",
    content: question.content ?? null,
    marks: question.marks ?? null,
    occurrence_count: question.occurrence_count ?? 0,
    topic_name: question.topic_name ?? "",
    difficulty: question.difficulty ?? null,
    question_type: question.question_type ?? null,
  }));
}

export default function ModelPapersSection({ subjectId, className = "" }) {
  const [generateError, setGenerateError] = useState(null);
  const [pollMs, setPollMs] = useState(0);
  const triggeredSubjectsRef = useRef(new Set());
  const legacyRegenerateRef = useRef(new Set());

  const { data: completedPapers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });
  const completedPaperCount = completedPapers.length;
  const hasEnoughData = hasEnoughDataForPredictedExam(completedPaperCount);

  const { data: papers = [], isFetching } = useGetCachedModelPapersQuery(subjectId, {
    skip: !subjectId,
    pollingInterval: pollMs,
  });
  const [generateModelPapers, { isLoading: isInvoking }] = useGenerateModelPapersMutation();

  const paper = papers.find((row) => row.paper_number === PAPER_NUMBER) ?? null;
  const questions = useMemo(() => normalizeCachedQuestions(paper, subjectId), [paper, subjectId]);
  const isGenerating = paper?.status === "generating";
  const isReady = hasEnoughData && paper?.status === "ready" && questions.length > 0;
  const isLegacyReady = hasEnoughData && paper?.status === "ready" && questions.length === 0;

  const desiredPollMs = subjectId && hasEnoughData && (isGenerating || isInvoking) ? POLL_INTERVAL_MS : 0;
  if (desiredPollMs !== pollMs) setPollMs(desiredPollMs);

  function trigger(id, { forceRegenerate = false } = {}) {
    setGenerateError(null);
    generateModelPapers({ subjectId: id, forceRegenerate })
      .unwrap()
      .catch((err) => setGenerateError({ subjectId: id, message: errorMessage(err) }));
  }

  useEffect(() => {
    if (!subjectId || !hasEnoughData || isFetching || isGenerating || isInvoking) return;
    if (isReady) return;
    if (isLegacyReady) {
      if (legacyRegenerateRef.current.has(subjectId)) return;
      legacyRegenerateRef.current.add(subjectId);
      trigger(subjectId, { forceRegenerate: true });
      return;
    }
    if (triggeredSubjectsRef.current.has(subjectId)) return;
    triggeredSubjectsRef.current.add(subjectId);
    trigger(subjectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot kickoff per subject
  }, [subjectId, hasEnoughData, isFetching, isGenerating, isInvoking, isReady, isLegacyReady]);

  if (!subjectId) return null;

  const currentError = generateError?.subjectId === subjectId ? generateError.message : null;
  const questionCount = isReady ? questions.length : 40;
  const insufficientDataMessage = buildPredictedExamInsufficientDataMessage(completedPaperCount);
  const showInsufficientData = !papersLoading && !hasEnoughData;
  const listStatus = papersLoading ? "checking" : isLegacyReady ? "refreshing" : !isReady ? "building" : "idle";
  const buildingLabel = BUILDING_LABELS[listStatus] ?? null;
  const showQuestionsSection = hasEnoughData && (Boolean(currentError) || !isReady || isReady);

  return (
    <section className={`dashboard-hub model-papers-section ${className}`.trim()} aria-label="Must-prepare questions">
      {hasEnoughData ? <PredictedExamPaperProofSection subjectId={subjectId} /> : null}

      {showInsufficientData && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            {insufficientDataMessage}
          </p>
        </div>
      )}

      {showQuestionsSection && !showInsufficientData && (
        <PredictedExamNextSection subjectId={subjectId} questionCount={questionCount} className="model-papers-section__questions">
          {currentError && (
            <div className="model-papers-section__error">
              {currentError}
              <button
                type="button"
                onClick={() => trigger(subjectId, { forceRegenerate: true })}
                disabled={isInvoking}
                className="model-papers-section__retry"
              >
                Try again
              </button>
            </div>
          )}

          {!isReady && buildingLabel && (
            <div className="model-papers-section__status-card">
              <AiProcessingStatus title={buildingLabel} />
            </div>
          )}

          {isReady && (
            <div className="report-question-list-page model-papers-section__list">
              <ReportQuestionList questions={questions} showRank hideAppearances />
            </div>
          )}
        </PredictedExamNextSection>
      )}
    </section>
  );
}
