import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import AiProcessingStatus from "./AiProcessingStatus";
import PredictedExamPaperProofSection from "./PredictedExamPaperProofSection";
import PredictedExamNextSection from "./PredictedExamNextSection";
import ReportQuestionList from "../report/ReportQuestionList";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import { useGetPapersForSubjectQuery } from "../../store/contentApi";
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
} from "../../utils/predictionAnalysis";
import "../../styles/component/DashboardOverview.scss";
import "../../styles/core/ModelPapersSection.scss";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";
import "../../styles/component/PredictedExamPaperIntro.scss";

const BUILDING_LABELS = {
  checking: "Checking prediction analysis…",
  building: "Building prediction analysis for your must-prepare shortlist",
  refreshing: "Refreshing prediction analysis",
};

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
  } = usePredictionAnalysisGenerate();

  const { data: completedPapers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });
  const completedPaperCount = completedPapers.length;
  const hasEnoughData = hasEnoughDataForPredictedExam(completedPaperCount);
  const isActiveSubject = subject?.id === subjectId;

  useEffect(() => {
    autoTriggeredRef.current = false;
  }, [subjectId]);

  useEffect(() => {
    if (!isActiveSubject || !subjectId || !hasEnoughData) return;
    if (isSubjectLoading || isReportGenerating || aiReady) return;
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
    aiReady,
    analysis,
    handleGenerate,
  ]);

  const questions = useMemo(
    () => (aiReady ? buildMustPrepareQuestionsFromAnalysis(analysis) : []),
    [aiReady, analysis],
  );
  const isReady = hasEnoughData && aiReady && questions.length > 0;

  if (!subjectId) return null;

  const insufficientDataMessage = buildPredictedExamInsufficientDataMessage(completedPaperCount);
  const showInsufficientData = !papersLoading && !hasEnoughData;
  const eligibilityMessage = buildEligibilityMessage(analysis);
  const analysisBlocked = hasEnoughData && !isSubjectLoading && !aiReady && !isReportGenerating && !canGeneratePredictionReport(analysis);
  const currentError =
    generateError
    || (analysisError ? buildPredictionAnalysisErrorMessage(analysisError) : null);
  const listStatus = papersLoading || isSubjectLoading
    ? "checking"
    : isReportGenerating
      ? "building"
      : !isReady
        ? "building"
        : "idle";
  const buildingLabel = BUILDING_LABELS[listStatus] ?? null;
  const showQuestionsSection = hasEnoughData && (Boolean(currentError) || !isReady || isReady);

  return (
    <section className={`dashboard-hub model-papers-section ${className}`.trim()} aria-label="Must-prepare questions">
      {hasEnoughData ? <PredictedExamPaperProofSection subjectId={subjectId} /> : null}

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

      {showQuestionsSection && !showInsufficientData && !analysisBlocked && (
        <PredictedExamNextSection
          subjectId={subjectId}
          questionCount={isReady ? questions.length : PREDICTED_SHORTLIST_SIZE}
          analysisReady={aiReady}
          className="model-papers-section__questions"
        >
          {currentError && (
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
          )}

          {!isReady && buildingLabel && !currentError && (
            <div className="model-papers-section__status-card">
              <AiProcessingStatus
                title={buildingLabel}
                message={`Your ${PREDICTED_SHORTLIST_SIZE} must-prepare questions come from the same shortlist as ${PREDICTION_ANALYSIS_LABEL}. Usually under a minute.`}
              />
              <p className="model-papers-section__analysis-note">
                We build {PREDICTION_ANALYSIS_LABEL} first so this list matches the repeat hits and paper breakdown there.
                {" "}
                <Link to={ROUTES.predictionAnalysis} className="model-papers-section__analysis-link">
                  Open {PREDICTION_ANALYSIS_LABEL}
                </Link>
              </p>
            </div>
          )}

          {isReady && (
            <div className="report-question-list-page model-papers-section__list">
              <ReportQuestionList questions={questions} showRank hideAppearances />
            </div>
          )}
        </PredictedExamNextSection>
      )}
    </section>
  );
}
