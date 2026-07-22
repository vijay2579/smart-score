import { SparkleIcon } from "../icons";
import { useAuth } from "../../context/AuthContext";
import { useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import { AI_PREDICTED_QUESTIONS_LABEL, PREDICTION_ANALYSIS_LABEL } from "../../routes/paths";
import { isMustPrepareReportReady } from "../../utils/predictionAnalysis";
import {
  buildTop40ShortlistSummary,
  PREDICTED_SHORTLIST_SIZE,
} from "../../utils/predictedExamPaper";
import "../../styles/component/PredictedExamPaperIntro.scss";

export default function PredictedExamNextSection({
  subjectId,
  questionCount,
  analysisReady = false,
  children,
  className = "",
}) {
  const { session, loading: authLoading } = useAuth();
  const { data: analysis } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId, schemeIds: [] },
    { skip: !subjectId || authLoading || !session?.access_token },
  );
  const reportReady = analysisReady && isMustPrepareReportReady(analysis);
  const summary = reportReady ? buildTop40ShortlistSummary(analysis) : null;
  const listCount =
    Number.isFinite(questionCount) && questionCount > 0 ? questionCount : PREDICTED_SHORTLIST_SIZE;

  if (!reportReady) return null;

  return (
    <section
      className={`predicted-exam-next ${className}`.trim()}
      aria-label="Fresh predicted questions"
    >
      <div className="predicted-exam-next__card">
        <header className="predicted-exam-next__head">
          <span className="predicted-exam-next__badge">
            <SparkleIcon className="predicted-exam-next__badge-icon" aria-hidden="true" />
            Your next exam
          </span>
          <h2 className="predicted-exam-next__title">{AI_PREDICTED_QUESTIONS_LABEL}</h2>
          <p className="predicted-exam-next__lede">
            {summary?.hasProof ? (
              <>
                Below are the predicted questions from past papers — the same shortlist tracked in{" "}
                <strong>{PREDICTION_ANALYSIS_LABEL}</strong>. On <strong>{summary.examLabel}</strong>,{" "}
                <strong>{summary.hitCount} questions</strong> from this list already matched (
                <strong>
                  {summary.hitMarks}/{summary.totalMarks} Marks, {summary.hitRate}%
                </strong>
                ) — start here for your next exam.
              </>
            ) : (
              <>
                Below are <strong>{listCount} predicted questions</strong> from past papers — ranked the same way as
                in <strong>{PREDICTION_ANALYSIS_LABEL}</strong>. Prepare them first for your next exam.
              </>
            )}
          </p>
        </header>

        <div className="predicted-exam-next__highlights" aria-label="Predicted questions shortlist summary">
          <span className="predicted-exam-next__pill predicted-exam-next__pill--blue">
            {listCount} questions
          </span>
          <span className="predicted-exam-next__pill predicted-exam-next__pill--indigo">
            Same as analysis
          </span>
          {summary?.hasProof ? (
            <span className="predicted-exam-next__pill predicted-exam-next__pill--emerald">
              {summary.hitRate}% on {summary.examLabel}
            </span>
          ) : (
            <span className="predicted-exam-next__pill predicted-exam-next__pill--emerald">Prepare first</span>
          )}
        </div>

        {children ? <div className="predicted-exam-next__body">{children}</div> : null}
      </div>
    </section>
  );
}
