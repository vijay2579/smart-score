import { Link } from "react-router-dom";
import AiProcessingStatus from "./AiProcessingStatus";
import { SparkleIcon } from "../icons";
import { useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import { PREDICTION_ANALYSIS_LABEL, ROUTES } from "../../routes/paths";
import {
  buildEligibilityMessage,
  isPredictionAiReady,
} from "../../utils/predictionAnalysis";
import {
  buildTop40ShortlistSummary,
  PREDICTED_SHORTLIST_SIZE,
} from "../../utils/predictedExamPaper";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/component/PredictedExamPaperIntro.scss";

function ProofMetric({ value, label, tone = "blue" }) {
  return (
    <div className={`predicted-exam-proof__metric predicted-exam-proof__metric--${tone}`}>
      <span className="predicted-exam-proof__metric-value">{value}</span>
      <span className="predicted-exam-proof__metric-label">{label}</span>
    </div>
  );
}

export default function PredictedExamPaperProofSection({ subjectId }) {
  const { data: analysis, isFetching: analysisLoading } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId, schemeIds: [] },
    { skip: !subjectId },
  );

  const summary = buildTop40ShortlistSummary(analysis);
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const proofReady = Boolean(analysis?.eligible && (isPredictionAiReady(analysis) || summary?.hasProof));
  const proofLoading = Boolean(subjectId && analysisLoading);

  return (
    <section className="predicted-exam-proof" aria-label="Past prediction proof">
      <div className="predicted-exam-proof__card">
        <header className="predicted-exam-proof__head">
          <span className="predicted-exam-proof__badge">
            <SparkleIcon className="predicted-exam-proof__badge-icon" aria-hidden="true" />
            Past prediction proof
          </span>
          <h2 className="predicted-exam-proof__title">Same shortlist as {PREDICTION_ANALYSIS_LABEL}</h2>
          <p className="predicted-exam-proof__lede">
            Direct repeat matches from our predicted shortlist on the latest real exam — the same repeat hits
            highlighted in {PREDICTION_ANALYSIS_LABEL}.
          </p>
        </header>

        {proofLoading ? (
          <AiProcessingStatus className="predicted-exam-proof__status" />
        ) : proofReady && summary?.hasProof ? (
          <div className="predicted-exam-proof__body">
            <div className="predicted-exam-proof__metrics" aria-label="Prediction proof summary">
              <ProofMetric value={PREDICTED_SHORTLIST_SIZE} label="Predicted" tone="violet" />
              <ProofMetric value={summary.hitCount} label="Appeared" tone="indigo" />
              <ProofMetric
                value={summary.totalMarks > 0 ? `${summary.hitMarks}/${summary.totalMarks}` : summary.hitMarks}
                label={summary.totalMarks > 0 ? "Marks (incl. optional)" : "Marks"}
                tone="blue"
              />
              {summary.hitRate > 0 ? (
                <ProofMetric value={`${summary.hitRate}%`} label="Of paper" tone="amber" />
              ) : null}
            </div>

            <p className="predicted-exam-proof__story">
              We predicted <strong>{PREDICTED_SHORTLIST_SIZE} questions</strong> from past papers — the same shortlist
              in <strong>{PREDICTION_ANALYSIS_LABEL}</strong> — and <strong>{summary.hitCount} questions</strong> matched
              on the <strong>{summary.examLabel}</strong> paper, worth{" "}
              <strong>{summary.marksContext.marksLabel}</strong>
              {summary.marksContext.totalContext ? (
                <span className="predicted-exam-proof__marks-note">
                  {" "}
                  ({summary.marksContext.totalContext})
                </span>
              ) : null}
              {summary.hitRate > 0 ? (
                <>
                  {" "}
                  — about <strong>{summary.hitRate}%</strong> of that paper your senior batchmate could have prepared
                  straight from this list
                </>
              ) : null}
              .
            </p>

            <div className="predicted-exam-proof__foot">
              <Link to={ROUTES.predictionAnalysis} className="predicted-exam-proof__cta">
                See full breakdown in {PREDICTION_ANALYSIS_LABEL}
                <span className="predicted-exam-proof__cta-arrow" aria-hidden="true">
                  →
                </span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="predicted-exam-proof__body">
            <p className="predicted-exam-proof__story">
              We predicted <strong>{PREDICTED_SHORTLIST_SIZE} questions</strong> from past papers — the same shortlist
              in <strong>{PREDICTION_ANALYSIS_LABEL}</strong>.{" "}
              {eligibilityMessage
                ? eligibilityMessage
                : `Open ${PREDICTION_ANALYSIS_LABEL} to see how many of those questions appeared on the latest paper, with marks breakdown.`}
            </p>

            {summary?.examLabel ? (
              <div className="predicted-exam-proof__metrics" aria-label="Prediction proof summary">
                <ProofMetric value={PREDICTED_SHORTLIST_SIZE} label="Predicted" tone="violet" />
                <ProofMetric value={summary.examLabel} label="Latest exam" tone="indigo" />
              </div>
            ) : null}

            <div className="predicted-exam-proof__foot">
              <Link to={ROUTES.predictionAnalysis} className="predicted-exam-proof__cta">
                Open {PREDICTION_ANALYSIS_LABEL}
                <span className="predicted-exam-proof__cta-arrow" aria-hidden="true">
                  →
                </span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
