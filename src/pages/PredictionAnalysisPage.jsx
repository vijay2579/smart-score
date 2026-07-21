import { useState } from "react";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import SubjectPaywall from "../components/core/SubjectPaywall";
import PredictionAnalysisGeneratingStatus from "../components/predictionAnalysis/PredictionAnalysisGeneratingStatus";
import PredictionConfidenceNote from "../components/predictionAnalysis/PredictionConfidenceNote";
import PredictionGenerateAction from "../components/predictionAnalysis/PredictionGenerateAction";
import PredictionReportPrompt from "../components/predictionAnalysis/PredictionReportPrompt";
import PredictionStaleReportBanner from "../components/predictionAnalysis/PredictionStaleReportBanner";
import PredictionStudyDepthReport from "../components/predictionAnalysis/PredictionStudyDepthReport";
import usePredictionAnalysisGenerate from "../hooks/usePredictionAnalysisGenerate";
import { PREDICTION_ANALYSIS_LABEL } from "../routes/paths";
import {
  buildEligibilityMessage,
  buildPredictionAnalysisErrorMessage,
  buildPredictionGenerateDisabledMessage,
  canGeneratePredictionReport,
  getPredictionCurrentExamLabel,
  getPredictionReportExamLabel,
  shouldShowPredictionGenerateButton,
} from "../utils/predictionAnalysis";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/PredictionAnalysisPage.scss";
import "../styles/component/PredictionAnalysisGeneratingStatus.scss";
import "../styles/core/PageActionFooter.scss";

function getSubjectDisplayName(subject) {
  return subjectDisplayName(subject);
}

const PAYWALL_TITLE = (subject) =>
  `Unlock prediction reports for ${subjectDisplayName(subject)}`;

const PAYWALL_DESCRIPTION =
  "See the full tier breakdown, every repeat hit on the latest paper, and the complete analytics view.";

function buildCompactReportPromptMessage(analysis, { generateError } = {}) {
  const examLabel = getPredictionCurrentExamLabel(analysis);

  if (generateError) {
    return `Generation failed for ${examLabel}. Tap Generate report to try again.`;
  }

  if (analysis?.ai_status === "failed") {
    return `Last run did not finish for ${examLabel}. Generate again to retry.`;
  }

  return `No report yet for ${examLabel}. Generate to see repeat hits and paper breakdown.`;
}

function renderPredictionIdleState({
  analysis,
  error,
  previewLocked,
  paywall,
  isAdmin,
  generateError,
}) {
  if (error) {
    return (
      <PredictionReportPrompt
        tone="rose"
        badge="Unavailable"
        title="Could not load prediction analysis"
        message={buildPredictionAnalysisErrorMessage(error)}
      />
    );
  }

  if (previewLocked) {
    return <div className="pred-report-prompt-wrap pred-report-prompt-wrap--paywall">{paywall}</div>;
  }

  const eligibilityMessage = buildEligibilityMessage(analysis);
  if (eligibilityMessage) {
    return (
      <PredictionReportPrompt
        tone="blue"
        badge="Not ready"
        title="More past papers needed"
        message={eligibilityMessage}
      />
    );
  }

  const showGenerateButton = shouldShowPredictionGenerateButton(analysis, { isAdmin });
  const compactMessage = buildCompactReportPromptMessage(analysis, { generateError });

  if (!showGenerateButton) {
    return (
      <PredictionReportPrompt
        tone="slate"
        badge="AI report"
        title="Report not available"
        message={compactMessage || "Prediction analysis is not ready for this subject yet."}
      />
    );
  }

  return (
    <PredictionReportPrompt
      tone="violet"
      badge="AI report"
      title="Generate your prediction report"
      message={compactMessage}
    />
  );
}

export default function PredictionAnalysisPage() {
  const {
    subject,
    analysis,
    error,
    isAdmin,
    isReportGenerating,
    previewLocked,
    pricing,
    isSubjectLoading,
    isRegenerateAction,
    handleGenerate,
    generateError,
    showReportContent,
    showIdleState,
    currentExamLabel,
    generatingStartedAt,
  } = usePredictionAnalysisGenerate();

  const reportExamLabel = analysis ? getPredictionReportExamLabel(analysis) : "";
  const subjectName = getSubjectDisplayName(subject);
  const examLabel = currentExamLabel || subjectName;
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

  const showGenerateButton =
    Boolean(subject) &&
    !isSubjectLoading &&
    shouldShowPredictionGenerateButton(analysis, { isAdmin });
  const generateDisabledReason = buildPredictionGenerateDisabledMessage(analysis);

  const idleState = renderPredictionIdleState({
    analysis,
    error,
    previewLocked,
    paywall,
    isAdmin,
    generateError,
  });
  const generatingState = (
    <div className="pred-report-prompt-wrap">
      <PredictionAnalysisGeneratingStatus
        examLabel={examLabel}
        isRegenerate={isRegenerateAction}
        startedAtMs={generatingStartedAt}
        footerNote={`Your ${PREDICTION_ANALYSIS_LABEL} and must-prepare shortlist share the same ranked list.`}
      />
    </div>
  );
  const pagePlaceholder = isReportGenerating ? generatingState : showIdleState ? idleState : null;

  return (
    <>
      <div className="page-with-action-footer pred-analysis-page">
        <div className="page-with-action-footer__scroll">
          <QuestionListPageShell
            subject={subject}
            isLoading={isSubjectLoading && !isReportGenerating}
            loadingLabel="Loading prediction analysis…"
            loadingDetail={
              subjectName
                ? `Fetching report data for ${subjectName}. Your previous subject’s report is hidden until the new one is ready.`
                : null
            }
            noSubjectMessage="Select a subject to see latest-exam readiness."
            emptyMessage={pagePlaceholder}
            emptyClassName="pred-report-prompt-wrap"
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
        </div>

        {showGenerateButton ? (
          <div className="page-action-footer pred-analysis-page__footer">
            <PredictionGenerateAction
              fullWidth
              isRegenerate={isRegenerateAction}
              isReportGenerating={isReportGenerating}
              generateError={generateError}
              disabled={!canGeneratePredictionReport(analysis)}
              disabledReason={generateDisabledReason}
              onGenerate={handleGenerate}
              errorClassName="pred-analysis-page__footer-error"
              disabledReasonClassName="pred-analysis-page__footer-hint"
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
