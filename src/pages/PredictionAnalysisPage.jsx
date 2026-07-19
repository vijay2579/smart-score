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

function getSubjectDisplayName(subject) {
  return subject?.full_name?.trim() || subject?.canonical_name?.trim() || "Selected subject";
}

export default function PredictionAnalysisPage() {
  const {
    subject,
    analysis,
    isAdmin,
    isLoading,
    error,
    isReportGenerating,
    isQuerySwitchPending,
    isAnalysisBusy,
    aiReady,
  } = usePredictionAnalysisGenerate();

  const eligible = Boolean(analysis?.eligible) && !isQuerySwitchPending;
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const examLabel = isQuerySwitchPending
    ? getSubjectDisplayName(subject)
    : formatLatestPaperLabel(analysis?.latest_paper);

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={Boolean(subject?.id) && isLoading && !analysis && !isQuerySwitchPending}
      loadingLabel="Loading…"
      noSubjectMessage="Select a subject to see latest-exam readiness."
      emptyMessage={
        error
          ? buildPredictionAnalysisErrorMessage(error)
          : eligibilityMessage ?? "Not available for this subject yet."
      }
      hasSourceItems={eligible}
      hasVisibleItems={eligible && !isAnalysisBusy}
    >
      {subject && isAnalysisBusy && (
        <PredictionAnalysisGeneratingOverlay
          fullPage
          examLabel={examLabel}
          isRegenerate={aiReady && isAdmin && isReportGenerating}
          isLoading={isQuerySwitchPending && !isReportGenerating}
        />
      )}

      {eligible && analysis && !isAnalysisBusy && (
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
