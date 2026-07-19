import { useMemo, useState } from "react";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import PredictionAnalysisGeneratingOverlay from "../components/predictionAnalysis/PredictionAnalysisGeneratingOverlay";
import PredictionConfidenceNote from "../components/predictionAnalysis/PredictionConfidenceNote";
import PredictionGeneratePromptPanel from "../components/predictionAnalysis/PredictionGeneratePromptPanel";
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
    generateError,
    isReportGenerating,
    isQuerySwitchPending,
    isAnalysisBusy,
    aiReady,
  } = usePredictionAnalysisGenerate();

  const eligible = Boolean(analysis?.eligible) && !isQuerySwitchPending;
  const hasSavedReport = isPredictionAiReady(analysis);
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const examLabel = isQuerySwitchPending
    ? getSubjectDisplayName(subject)
    : formatLatestPaperLabel(analysis?.latest_paper);

  const isSubjectLoading = Boolean(subject?.id) && (isQuerySwitchPending || (isLoading && !analysis));
  const showReport = eligible && analysis && !isAnalysisBusy && hasSavedReport;
  const showGeneratePrompt = eligible && analysis && !isAnalysisBusy && !hasSavedReport;
  const suppressEmptyState = isSubjectLoading || isAnalysisBusy;
  const [paperOpen, setPaperOpen] = useState(false);

  return (
    <>
      <QuestionListPageShell
        subject={subject}
        isLoading={isSubjectLoading}
        loadingLabel="Loading report…"
        noSubjectMessage="Select a subject to see latest-exam readiness."
        emptyMessage={
          error
            ? buildPredictionAnalysisErrorMessage(error)
            : eligibilityMessage ?? "Not available for this subject yet."
        }
        filteredEmptyMessage={
          showGeneratePrompt ? (
            <PredictionGeneratePromptPanel analysis={analysis} generateError={generateError} />
          ) : undefined
        }
        hasSourceItems={eligible || suppressEmptyState}
        hasVisibleItems={showReport}
      >
        {showReport && (
          <div className="dashboard-overview">
            <section className="dashboard-hub" aria-label="Prediction analysis">
              <header className="dashboard-hub__intro">
                <PredictionConfidenceNote
                  analysis={analysis}
                  examLabel={formatLatestPaperLabel(analysis?.latest_paper)}
                  onViewPaper={() => setPaperOpen(true)}
                />
              </header>

              <div className="dashboard-hub__spotlight">
                <PredictionStudyDepthReport
                  analysis={analysis}
                  subjectId={subject?.id}
                  subject={subject}
                  paperOpen={paperOpen}
                  onPaperOpenChange={setPaperOpen}
                />
              </div>
            </section>
          </div>
        )}
      </QuestionListPageShell>

      {subject && isReportGenerating && (
        <PredictionAnalysisGeneratingOverlay
          fullPage
          examLabel={examLabel}
          isRegenerate={aiReady && isAdmin}
        />
      )}
    </>
  );
}
