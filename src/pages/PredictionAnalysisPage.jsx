import { useEffect, useMemo, useState } from "react";
import AppButton from "../components/core/AppButton";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import PaperPicker from "../components/core/PaperPicker";
import SubjectPaywall from "../components/core/SubjectPaywall";
import ViewOriginalPaperLink from "../components/core/ViewOriginalPaperLink";
import PredictionAnalysisGeneratingStatus from "../components/predictionAnalysis/PredictionAnalysisGeneratingStatus";
import PredictionConfidenceNote from "../components/predictionAnalysis/PredictionConfidenceNote";
import PredictionGenerateAction from "../components/predictionAnalysis/PredictionGenerateAction";
import PredictionReportPrompt from "../components/predictionAnalysis/PredictionReportPrompt";
import PredictionStaleReportBanner from "../components/predictionAnalysis/PredictionStaleReportBanner";
import PredictionStudyDepthReport from "../components/predictionAnalysis/PredictionStudyDepthReport";
import { LockIcon } from "../components/icons";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useUpgradeModal } from "../context/UpgradeModalContext";
import usePredictionAnalysisGenerate from "../hooks/usePredictionAnalysisGenerate";
import {
  useGetPapersForSubjectQuery,
  useGetSubjectSemesterOptionsQuery,
} from "../store/contentApi";
import { PREDICTION_ANALYSIS_LABEL } from "../routes/paths";
import {
  buildPredictionComparedResultsLabel,
  buildPredictionAnalysisErrorMessage,
  canGeneratePredictionReport,
  getPredictionCurrentExamLabel,
  getPredictionReportExamLabel,
  shouldShowPredictionGenerateButton,
} from "../utils/predictionAnalysis";
import { formatPaperLabel } from "../utils/examVariant";
import {
  buildPredictedExamInsufficientDataMessage,
  hasEnoughDataForPredictedExam,
} from "../utils/predictedExamPaper";
import { resolveQuestionPaperPdfUrl } from "../utils/questionPaperUrl";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/PredictionAnalysisPage.scss";
import "../styles/component/PredictionAnalysisGeneratingStatus.scss";
import "../styles/core/PageActionFooter.scss";

function getSubjectDisplayName(subject) {
  return subjectDisplayName(subject);
}

const PAYWALL_TITLE = (subject) =>
  `Unlock ${PREDICTION_ANALYSIS_LABEL.toLowerCase()} for ${subjectDisplayName(subject)}`;

const PAYWALL_DESCRIPTION =
  "See the full tier breakdown, every repeat hit on the selected previous paper, and the complete analytics view.";

function buildCompactReportPromptMessage(analysis, { generateError, paperLabel } = {}) {
  const examLabel = paperLabel || getPredictionCurrentExamLabel(analysis);

  if (generateError) {
    return `Generation failed for ${examLabel}. Tap Generate predictions to try again.`;
  }

  if (analysis?.ai_status === "failed") {
    return `Last run did not finish for ${examLabel}. Generate again to retry.`;
  }

  return `No report yet for ${examLabel}. Generate predictions to see repeat hits and paper breakdown.`;
}

function renderPredictionIdleState({
  analysis,
  error,
  previewLocked,
  paywall,
  isAdmin,
  generateError,
  paperLabel,
  gateMessage,
  insufficientDataMessage,
}) {
  if (gateMessage) {
    return (
      <PredictionReportPrompt
        tone="blue"
        badge="Previous semester"
        title={gateMessage.title}
        message={gateMessage.message}
      />
    );
  }

  if (error) {
    return (
      <PredictionReportPrompt
        tone="rose"
        badge="Unavailable"
        title={`Could not load ${PREDICTION_ANALYSIS_LABEL.toLowerCase()}`}
        message={buildPredictionAnalysisErrorMessage(error)}
      />
    );
  }

  if (previewLocked) {
    return <div className="pred-report-prompt-wrap pred-report-prompt-wrap--paywall">{paywall}</div>;
  }

  if (insufficientDataMessage) {
    return (
      <div className="dashboard-spotlight dashboard-spotlight--empty pred-analysis-page__insufficient" role="status">
        <p className="dashboard-spotlight__empty-text">{insufficientDataMessage}</p>
      </div>
    );
  }

  const showGenerateButton = shouldShowPredictionGenerateButton(analysis, { isAdmin });
  const compactMessage = buildCompactReportPromptMessage(analysis, { generateError, paperLabel });

  if (!showGenerateButton) {
    return (
      <PredictionReportPrompt
        tone="slate"
        badge="AI report"
        title="Report not available"
        message={compactMessage || `${PREDICTION_ANALYSIS_LABEL} is not ready for this subject yet.`}
      />
    );
  }

  return (
    <PredictionReportPrompt
      tone="violet"
      badge="AI report"
      title="Generate previous-paper predictions"
      message={compactMessage}
    />
  );
}

export default function PredictionAnalysisPage() {
  const { profile } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const { subject, setSubject, semester, setSemester } = useSelectedSubject();
  const {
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

  // Prefer previous-semester subjects when the profile is in semester 2+,
  // but never hard-block semester 1 (or missing previous-sem catalog) —
  // "previous paper" still means the latest completed exam for the subject.
  const previousSem =
    Number.isFinite(Number(profile?.current_sem)) && Number(profile.current_sem) > 1
      ? Number(profile.current_sem) - 1
      : null;

  const { data: semesterOptions = [] } = useGetSubjectSemesterOptionsQuery(
    { branchId: profile?.branch_id, programId: profile?.program_id },
    { skip: !profile?.branch_id },
  );
  const previousSemAvailable =
    previousSem != null && semesterOptions.some((sem) => Number(sem) === previousSem);

  useEffect(() => {
    if (!previousSemAvailable) return;

    if (semester !== previousSem) {
      setSemester(previousSem);
    }
    if (subject && Number(subject.semester) !== previousSem) {
      setSubject(null);
    }
  }, [previousSemAvailable, previousSem, semester, subject, setSemester, setSubject]);

  const subjectSemester = Number(subject?.semester ?? semester);
  const isEligibleSubject =
    Boolean(subject) &&
    (!previousSemAvailable ||
      (Number.isFinite(subjectSemester) && subjectSemester === previousSem));

  const { data: completedPapers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(
    subject?.id,
    { skip: !subject?.id || !isEligibleSubject },
  );

  const lastPreviousPaper = useMemo(
    () => (completedPapers.length > 0 ? [completedPapers[0]] : []),
    [completedPapers],
  );

  const [selectedPaper, setSelectedPaper] = useState(null);

  useEffect(() => {
    setSelectedPaper(null);
  }, [subject?.id]);

  useEffect(() => {
    if (!isEligibleSubject) {
      setSelectedPaper(null);
      return;
    }
    if (lastPreviousPaper.length === 0) {
      setSelectedPaper(null);
      return;
    }
    setSelectedPaper(lastPreviousPaper[0]);
  }, [isEligibleSubject, lastPreviousPaper]);

  const hasPreviousPaper = Boolean(selectedPaper?.id);
  const paperLabel = selectedPaper ? formatPaperLabel(selectedPaper) : "";

  const gateMessage = useMemo(() => {
    if (!subject || !previousSemAvailable) return null;

    if (!isEligibleSubject) {
      return {
        title: `Select a Semester ${previousSem} subject`,
        message: `When your profile is in Semester ${Number(profile?.current_sem)}, this page prefers Semester ${previousSem} subjects so you can score predictions against that completed exam paper.`,
      };
    }

    return null;
  }, [
    subject,
    previousSem,
    previousSemAvailable,
    isEligibleSubject,
    profile?.current_sem,
  ]);

  const hasEnoughPapers = hasEnoughDataForPredictedExam(completedPapers.length);
  const insufficientDataMessage =
    isEligibleSubject && !papersLoading && !hasEnoughPapers && !showReportContent
      ? buildPredictedExamInsufficientDataMessage(completedPapers.length)
      : null;

  const reportExamLabel = analysis ? getPredictionReportExamLabel(analysis) : "";
  const subjectName = getSubjectDisplayName(subject);
  const examLabel = paperLabel || currentExamLabel || subjectName;
  const [paperOpen, setPaperOpen] = useState(false);
  const selectedPaperPdfUrl = selectedPaper ? resolveQuestionPaperPdfUrl(selectedPaper) : null;
  const comparedResultsLabel = buildPredictionComparedResultsLabel(paperLabel || reportExamLabel);
  const universityShort =
    profile?.university?.short_name?.trim() || profile?.university?.name?.trim() || "";
  const previousPaperPdfLabel = paperLabel
    ? universityShort
      ? `${universityShort} question paper · ${paperLabel}`
      : `Question paper · ${paperLabel}`
    : universityShort
      ? `${universityShort} question paper`
      : "Question paper";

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

  const canShowGenerateUi =
    Boolean(isEligibleSubject) && !gateMessage && hasPreviousPaper && hasEnoughPapers;
  // Keep a ready report visible even while paper list is still resolving.
  const canShowReportUi = Boolean(showReportContent && isEligibleSubject && !gateMessage);
  const showGenerateButton =
    canShowGenerateUi &&
    !isSubjectLoading &&
    shouldShowPredictionGenerateButton(analysis, { isAdmin });
  const showQuestionsCta = Boolean(canShowReportUi && hasPreviousPaper && comparedResultsLabel);

  const idleState = renderPredictionIdleState({
    analysis,
    error,
    previewLocked,
    paywall,
    isAdmin,
    generateError,
    paperLabel,
    gateMessage,
    insufficientDataMessage,
  });
  const generatingState = (
    <div className="pred-report-prompt-wrap">
      <PredictionAnalysisGeneratingStatus
        examLabel={examLabel}
        isRegenerate={isRegenerateAction}
        startedAtMs={generatingStartedAt}
        footerNote={`Your ${PREDICTION_ANALYSIS_LABEL} and predicted-questions shortlist share the same ranked list.`}
      />
    </div>
  );
  const pagePlaceholder =
    isReportGenerating
      ? generatingState
      : showIdleState || gateMessage || insufficientDataMessage
        ? idleState
        : null;

  return (
    <>
      <div className="page-with-action-footer pred-analysis-page">
        <div className="page-with-action-footer__scroll">
          {isEligibleSubject ? (
            <section className="pred-analysis-page__paper-bar" aria-label="Previous paper">
              <div className="pred-analysis-page__paper-card">
                <span className="pred-analysis-page__paper-label">Previous paper</span>

                <div className="pred-analysis-page__paper-controls">
                  <PaperPicker
                    compact
                    subjectId={subject.id}
                    paper={selectedPaper}
                    onChange={setSelectedPaper}
                    locked={false}
                    clearable={false}
                    papers={lastPreviousPaper}
                    placeholderWhenReady="Select last previous paper"
                    className="pred-analysis-page__paper-picker"
                    menuClassName="searchable-select__menu--sessions"
                  />

                  <div className="pred-analysis-page__paper-actions">
                    {showQuestionsCta ? (
                      <AppButton
                        variant="primary"
                        size="sm"
                        className={`pred-analysis-page__questions-btn${previewLocked ? " pred-analysis-page__questions-btn--locked" : ""}`}
                        onClick={() =>
                          previewLocked ? openUpgradeModal(subject) : setPaperOpen(true)
                        }
                        aria-label={
                          previewLocked
                            ? `Unlock subject to see ${comparedResultsLabel}`
                            : comparedResultsLabel
                        }
                      >
                        {previewLocked ? (
                          <LockIcon className="pred-analysis-page__questions-lock" aria-hidden="true" />
                        ) : null}
                        <span className="pred-analysis-page__questions-label">{comparedResultsLabel}</span>
                      </AppButton>
                    ) : null}

                    {selectedPaperPdfUrl && !previewLocked ? (
                      <ViewOriginalPaperLink
                        pdfUrl={selectedPaperPdfUrl}
                        title={previousPaperPdfLabel}
                        label={previousPaperPdfLabel}
                        className="pred-analysis-page__pdf-link"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          <QuestionListPageShell
            subject={subject}
            isLoading={(isSubjectLoading || papersLoading) && !isReportGenerating && !gateMessage}
            loadingLabel={`Loading ${PREDICTION_ANALYSIS_LABEL.toLowerCase()}…`}
            loadingDetail={
              subjectName
                ? `Fetching report data for ${subjectName}. Your previous subject’s report is hidden until the new one is ready.`
                : null
            }
            noSubjectMessage={
              previousSemAvailable
                ? `Select a Semester ${previousSem} subject to generate previous-paper predictions.`
                : "Select a subject with a completed exam paper to generate previous-paper predictions."
            }
            emptyMessage={pagePlaceholder}
            emptyClassName="pred-report-prompt-wrap"
            hasSourceItems={Boolean(canShowReportUi)}
            hasVisibleItems={Boolean(canShowReportUi)}
          >
            {canShowReportUi && (
              <div className="dashboard-overview">
                <section
                  className={`dashboard-hub${previewLocked ? " dashboard-hub--preview" : ""}`}
                  aria-label={PREDICTION_ANALYSIS_LABEL}
                >
                  <PredictionStaleReportBanner analysis={analysis} />
                  <header className="dashboard-hub__intro">
                    <PredictionConfidenceNote analysis={analysis} examLabel={reportExamLabel} />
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
              disabled={!canGeneratePredictionReport(analysis) || !hasPreviousPaper}
              disabledReason={
                !hasPreviousPaper ? "Select a previous paper to generate predictions." : null
              }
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
