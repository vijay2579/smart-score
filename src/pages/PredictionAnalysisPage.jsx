import { useState } from "react";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import PredictionAnalysisGeneratingOverlay from "../components/predictionAnalysis/PredictionAnalysisGeneratingOverlay";
import PredictionConfidenceNote from "../components/predictionAnalysis/PredictionConfidenceNote";
import PredictionStaleReportBanner from "../components/predictionAnalysis/PredictionStaleReportBanner";
import PredictionStudyDepthReport from "../components/predictionAnalysis/PredictionStudyDepthReport";
import usePredictionAnalysisGenerate from "../hooks/usePredictionAnalysisGenerate";
import {
  buildPredictionAnalysisErrorMessage,
  getPredictionCurrentExamLabel,
  getPredictionReportExamLabel,
  hasPredictionPreviewData,
} from "../utils/predictionAnalysis";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/PredictionAnalysisPage.scss";

function getSubjectDisplayName(subject) {
  return subjectDisplayName(subject);
}

const PAYWALL_TITLE = (subject) =>
  `Unlock prediction reports for ${subjectDisplayName(subject)}`;

const PAYWALL_DESCRIPTION =
  "See the full tier breakdown, every repeat hit on the latest paper, and the complete analytics view.";

function renderPredictionIdleState({ error, previewLocked, paywall }) {
  if (error) {
    return buildPredictionAnalysisErrorMessage(error);
  }

  if (previewLocked) {
    return <div className="pred-analysis-empty pred-analysis-empty--paywall">{paywall}</div>;
  }

  return null;
}

export default function PredictionAnalysisPage() {
  const {
    subject,
    analysis,
    error,
    isReportGenerating,
    isAnalysisBusy,
    previewLocked,
    pricing,
    isSubjectLoading,
    isRegenerateAction,
  } = usePredictionAnalysisGenerate();

  const reportExamLabel = analysis ? getPredictionReportExamLabel(analysis) : "";
  const currentExamLabel = analysis ? getPredictionCurrentExamLabel(analysis) : getSubjectDisplayName(subject);
  const subjectName = getSubjectDisplayName(subject);

  const showReportContent =
    Boolean(subject) &&
    !isSubjectLoading &&
    hasPredictionPreviewData(analysis, { requireAiReport: previewLocked }) &&
    !isAnalysisBusy;
  const showIdleState = Boolean(subject) && !isSubjectLoading && !showReportContent && !isAnalysisBusy;
  const [paperOpen, setPaperOpen] = useState(false);

  const paywall = previewLocked ? (
    <SubjectPaywall
      subject={subject}
      pricing={pricing}
      variant="preview"
      className="pred-study-report__paywall"
      title={PAYWALL_TITLE(subject)}
      description={PAYWALL_DESCRIPTION}
    />
  ) : null;

  const idleState = renderPredictionIdleState({
    error,
    previewLocked,
    paywall,
  });

  return (
    <>
      <QuestionListPageShell
        subject={subject}
        isLoading={isSubjectLoading}
        loadingLabel="Loading prediction analysis…"
        loadingDetail={
          subjectName
            ? `Fetching report data for ${subjectName}. Your previous subject’s report is hidden until the new one is ready.`
            : null
        }
        noSubjectMessage="Select a subject to see latest-exam readiness."
        emptyMessage={showIdleState ? idleState : null}
        hasSourceItems={showReportContent}
        hasVisibleItems={showReportContent}
      >
        {showReportContent && (
          <div className="dashboard-overview">
            <section
              className={`dashboard-hub${previewLocked ? " dashboard-hub--preview" : ""}`}
              aria-label="Prediction analysis"
            >
              <PredictionStaleReportBanner analysis={analysis} />
              <header className="dashboard-hub__intro">
                <PredictionConfidenceNote
                  analysis={analysis}
                  examLabel={reportExamLabel}
                  previewLocked={previewLocked}
                  subject={subject}
                  onViewPaper={() => setPaperOpen(true)}
                />
              </header>

              <div className="dashboard-hub__spotlight">
                <PredictionStudyDepthReport
                  analysis={analysis}
                  subjectId={subject?.id}
                  subject={subject}
                  previewLocked={previewLocked}
                  paywall={paywall}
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
          examLabel={currentExamLabel}
          isRegenerate={isRegenerateAction}
        />
      )}
    </>
  );
}
