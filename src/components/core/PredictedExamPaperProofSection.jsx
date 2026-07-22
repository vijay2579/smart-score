import { Link } from "react-router-dom";
import AiProcessingStatus from "./AiProcessingStatus";
import { SparkleIcon } from "../icons";
import { useAuth } from "../../context/AuthContext";
import { useGetPredictionRetrospectiveAnalysisQuery } from "../../store/contentApi";
import { PREDICTION_ANALYSIS_LABEL, ROUTES } from "../../routes/paths";
import {
  buildPredictionComparedResultsLabel,
  isMustPrepareReportReady,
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
  const { session, loading: authLoading } = useAuth();
  const { data: analysis, isFetching: analysisLoading } = useGetPredictionRetrospectiveAnalysisQuery(
    { subjectId, schemeIds: [] },
    { skip: !subjectId || authLoading || !session?.access_token },
  );

  const reportReady = isMustPrepareReportReady(analysis);
  const summary = reportReady ? buildTop40ShortlistSummary(analysis) : null;
  const comparedResultsLabel = buildPredictionComparedResultsLabel(summary?.examLabel);

  if (!subjectId) return null;
  if (analysisLoading && !reportReady) {
    return (
      <section className="predicted-exam-proof" aria-label="Past prediction proof">
        <div className="predicted-exam-proof__card">
          <AiProcessingStatus className="predicted-exam-proof__status" />
        </div>
      </section>
    );
  }
  if (!reportReady || !summary) return null;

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

        <div className="predicted-exam-proof__body">
          {summary.hasProof ? (
            <>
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
            </>
          ) : (
            <p className="predicted-exam-proof__story">
              Your {PREDICTION_ANALYSIS_LABEL} shortlist is ready for <strong>{summary.examLabel}</strong>. Open the full
              report to see repeat hits and marks breakdown on the latest paper.
            </p>
          )}

          <div className="predicted-exam-proof__foot">
            <Link
              to={ROUTES.predictionAnalysis}
              className="app-btn app-btn--primary app-btn--sm predicted-exam-proof__cta"
            >
              {comparedResultsLabel}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
