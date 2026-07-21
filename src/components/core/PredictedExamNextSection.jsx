import { SparkleIcon } from "../icons";
import { useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import { AI_PREDICTED_QUESTIONS_LABEL, PREDICTION_ANALYSIS_LABEL } from "../../routes/paths";
import {
  buildTop40ShortlistSummary,
  PREDICTED_SHORTLIST_SIZE,
} from "../../utils/predictedExamPaper";
import "../../styles/component/PredictedExamPaperIntro.scss";

export default function PredictedExamNextSection({
  subjectId,
  questionCount,
  analysisReady = true,
  children,
  className = "",
}) {
  const { data: analysis } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId, schemeIds: [] },
    { skip: !subjectId },
  );
  const summary = buildTop40ShortlistSummary(analysis);
  const listCount =
    Number.isFinite(questionCount) && questionCount > 0 ? questionCount : PREDICTED_SHORTLIST_SIZE;

  return (
    <section
      className={`predicted-exam-next ${className}`.trim()}
      aria-label="Fresh must-prepare questions"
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
                  {summary.hitMarks}/{summary.totalMarks} marks, {summary.hitRate}%
                </strong>
                ) — start here for your next exam.
              </>
            ) : !analysisReady ? (
              <>
                Your must-prepare shortlist is pulled from <strong>{PREDICTION_ANALYSIS_LABEL}</strong> once that report
                finishes — the same top {listCount} repeat questions ranked from past papers before the latest exam.
              </>
            ) : (
              <>
                Below are <strong>{listCount} predicted questions</strong> from past papers — ranked the same way as
                in <strong>{PREDICTION_ANALYSIS_LABEL}</strong>. Prepare them first for your next exam.
              </>
            )}
          </p>
        </header>

        <div className="predicted-exam-next__highlights" aria-label="Must-prepare shortlist summary">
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
