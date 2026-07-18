import QuestionListPageShell from "../components/core/QuestionListPageShell";
import { SparkleIcon } from "../components/icons";
import PredictionAnalysisGeneratingOverlay from "../components/predictionAnalysis/PredictionAnalysisGeneratingOverlay";
import PredictionStudyDepthReport from "../components/predictionAnalysis/PredictionStudyDepthReport";
import usePredictionAnalysisGenerate from "../hooks/usePredictionAnalysisGenerate";
import {
  buildEligibilityMessage,
  buildPredictionAnalysisErrorMessage,
  formatLatestPaperLabel,
  isPredictionAiReady,
} from "../utils/predictionAnalysis";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/PredictionAnalysisPage.scss";

export default function PredictionAnalysisPage() {
  const { subject, analysis, isFetching, error, isReportGenerating, aiReady } =
    usePredictionAnalysisGenerate();

  const eligible = Boolean(analysis?.eligible);
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const examLabel = formatLatestPaperLabel(analysis?.latest_paper);

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching && !analysis}
      loadingLabel="Loading…"
      noSubjectMessage="Select a subject to see latest-exam readiness."
      emptyMessage={
        error
          ? buildPredictionAnalysisErrorMessage(error)
          : eligibilityMessage ?? "Not available for this subject yet."
      }
      hasSourceItems={eligible}
      hasVisibleItems={eligible && !isReportGenerating}
    >
      {eligible && analysis && isReportGenerating && (
        <PredictionAnalysisGeneratingOverlay
          fullPage
          examLabel={examLabel}
          isRegenerate={aiReady}
        />
      )}

      {eligible && analysis && !isReportGenerating && (
        <div className="dashboard-overview">
          <section className="dashboard-hub" aria-label="Prediction analysis">
            <header className="dashboard-hub__intro">
              <span className="dashboard-hub__badge">
                <SparkleIcon className="dashboard-hub__badge-icon" aria-hidden="true" />
                Prediction analysis
              </span>
            </header>

            <div className="dashboard-hub__spotlight">
              <PredictionStudyDepthReport
                analysis={analysis}
                subjectId={subject?.id}
                subject={subject}
              />
            </div>
          </section>
        </div>
      )}
    </QuestionListPageShell>
  );
}
