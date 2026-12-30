import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import Loader from "./Loader";
import PredictedExamPaperProofSection from "./PredictedExamPaperProofSection";
import PredictedExamNextSection from "./PredictedExamNextSection";
import ReportQuestionList from "../report/ReportQuestionList";
import ModuleTabsAccordion from "../report/ModuleTabsAccordion";
import PredictionAnalysisGeneratingStatus from "../predictionAnalysis/PredictionAnalysisGeneratingStatus";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import { useGetModulePredictedQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";
import { PREDICTION_ANALYSIS_LABEL, ROUTES } from "../../routes/paths";
import {
  buildMustPrepareQuestionsFromAnalysis,
  buildPredictedExamInsufficientDataMessage,
  hasEnoughDataForPredictedExam,
  PREDICTED_SHORTLIST_SIZE,
} from "../../utils/predictedExamPaper";
import {
  buildEligibilityMessage,
  buildPredictionAnalysisErrorMessage,
  canGeneratePredictionReport,
  isMustPrepareReportReady,
} from "../../utils/predictionAnalysis";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/core/ModelPapersSection.scss";
import "../../styles/core/QuestionListPageShell.scss";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";
import "../../styles/component/PredictedExamPaperIntro.scss";
import "../../styles/component/PredictionAnalysisGeneratingStatus.scss";

export default function ModelPapersSection({ subjectId, className = "" }) {
  const autoTriggeredRef = useRef(false);
  const {
    subject,
    analysis,
    isSubjectLoading,
    isReportGenerating,
    aiReady,
    handleGenerate,
    generateError,
    error: analysisError,
    isRegenerateAction,
    currentExamLabel,
    generatingStartedAt,
  } = usePredictionAnalysisGenerate();

  const { data: completedPapers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });
  const completedPaperCount = completedPapers.length;
  const hasEnoughData = hasEnoughDataForPredictedExam(completedPaperCount);
  const isActiveSubject = subject?.id === subjectId;
  const reportReady = aiReady && isMustPrepareReportReady(analysis);
  const subjectName = subjectDisplayName(subject);
  const examLabel = currentExamLabel || subjectName;

  useEffect(() => {
    autoTriggeredRef.current = false;
  }, [subjectId]);

  useEffect(() => {
    if (!isActiveSubject || !subjectId || !hasEnoughData) return;
    if (isSubjectLoading || isReportGenerating || reportReady) return;
    if (!canGeneratePredictionReport(analysis)) return;
    if (autoTriggeredRef.current) return;

    autoTriggeredRef.current = true;
    handleGenerate();
  }, [
    isActiveSubject,
    subjectId,
    hasEnoughData,
    isSubjectLoading,
    isReportGenerating,
    reportReady,
    analysis,
    handleGenerate,
  ]);

  const { data: moduleGroups = [] } = useGetModulePredictedQuestionsQuery(subjectId, {
    skip: !subjectId || !reportReady,
  });

  // Prediction is capped at 8 questions per module so every module of
  // the subject is covered. Falls back to the saved report shortlist
  // when the per-module pool is unavailable.
  const questions = useMemo(() => {
    const fromModules = moduleGroups.flatMap((group) => group.questions ?? []);
    if (fromModules.length > 0) return fromModules;
    return reportReady ? buildMustPrepareQuestionsFromAnalysis(analysis) : [];
  }, [reportReady, analysis, moduleGroups]);
  const moduleGroupsForUi = useMemo(
    () => moduleGroups.reduce((acc, group) => {
      const prev = acc[acc.length - 1];
      const startIndex = prev ? prev.startIndex + prev.items.length : 0;
      acc.push({ unit: group.unit, items: group.questions, startIndex });
      return acc;
    }, []),
    [moduleGroups],
  );
  const showModules = moduleGroups.length > 0;
  const isReady = reportReady && questions.length > 0;

  if (!subjectId) return null;

  const insufficientDataMessage = buildPredictedExamInsufficientDataMessage(completedPaperCount);
  const showInsufficientData = !papersLoading && !hasEnoughData;
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const willAutoGenerate =
    isActiveSubject
    && Boolean(subjectId)
    && hasEnoughData
    && !isSubjectLoading
    && !isReportGenerating
    && !reportReady
    && canGeneratePredictionReport(analysis);
  const analysisBlocked =
    hasEnoughData
    && !isSubjectLoading
    && !reportReady
    && !isReportGenerating
    && !willAutoGenerate
    && !canGeneratePredictionReport(analysis);
  const currentError =
    generateError
    || (analysisError ? buildPredictionAnalysisErrorMessage(analysisError) : null);
  const showGenerating =
    !reportReady
    && isReportGenerating
    && !currentError
    && !showInsufficientData
    && !analysisBlocked;
  const showChecking =
    hasEnoughData
    && !showInsufficientData
    && !analysisBlocked
    && !showGenerating
    && !willAutoGenerate
    && !currentError
    && (papersLoading || isSubjectLoading);
  const showReportPrompt =
    hasEnoughData
    && !showInsufficientData
    && !analysisBlocked
    && !showGenerating
    && !willAutoGenerate
    && !showChecking
    && !reportReady
    && !currentError;
  const showPapersLoading = papersLoading && !hasEnoughData && !showInsufficientData;

  return (
    <section className={`dashboard-hub model-papers-section ${className}`.trim()} aria-label="Predicted questions">
      {hasEnoughData && reportReady ? <PredictedExamPaperProofSection subjectId={subjectId} /> : null}

      {showPapersLoading && (
        <div className="model-papers-section__loading pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label="Loading past papers…" size="sm" />
          <p className="pred-analysis-page-loading__detail">Checking whether this subject has enough data for predictions.</p>
        </div>
      )}

      {showInsufficientData && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            {insufficientDataMessage}
          </p>
        </div>
      )}

      {analysisBlocked && !showInsufficientData && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            {eligibilityMessage}
          </p>
        </div>
      )}

      {!reportReady && (showGenerating || willAutoGenerate) && (
        <PredictionAnalysisGeneratingStatus
          examLabel={examLabel}
          isRegenerate={isRegenerateAction}
          startedAtMs={generatingStartedAt}
          footerNote={`Your ${PREDICTED_SHORTLIST_SIZE} predicted questions use the same ranked list — they will appear here as soon as the report finishes.`}
          className="model-papers-section__generating"
        />
      )}

      {showChecking && (
        <div className="model-papers-section__loading pred-analysis-page-loading" role="status" aria-live="polite">
          <Loader label="Checking prediction analysis…" size="sm" />
          <p className="pred-analysis-page-loading__detail">
            Looking for an existing report for {subjectName || "this subject"}.
          </p>
        </div>
      )}

      {showReportPrompt && (
        <div className="model-papers-section__empty dashboard-spotlight dashboard-spotlight--empty" role="status">
          <p className="dashboard-spotlight__empty-text model-papers-section__empty-message">
            Generate your {PREDICTION_ANALYSIS_LABEL} report for this subject first — your predicted-questions shortlist appears
            here once that report is ready.
          </p>
          <Link to={ROUTES.predictionAnalysis} className="app-btn app-btn--primary app-btn--sm mt-3">
            Open {PREDICTION_ANALYSIS_LABEL}
          </Link>
        </div>
      )}

      {hasEnoughData && !showInsufficientData && !analysisBlocked && currentError && (
        <div className="model-papers-section__error-wrap">
          <div className="model-papers-section__error">
            {currentError}
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isReportGenerating || !canGeneratePredictionReport(analysis)}
              className="model-papers-section__retry"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {isReady && (
        <PredictedExamNextSection
          subjectId={subjectId}
          questionCount={questions.length}
          analysisReady
          className="model-papers-section__questions"
        >
          {showModules ? (
            <div className="report-question-list-page model-papers-section__list">
              <ModuleTabsAccordion groups={moduleGroupsForUi} hideAppearances />
            </div>
          ) : (
            <div className="report-question-list-page model-papers-section__list">
              <ReportQuestionList questions={questions} showRank hideAppearances />
            </div>
          )}
        </PredictedExamNextSection>
      )}
    </section>
  );
}
