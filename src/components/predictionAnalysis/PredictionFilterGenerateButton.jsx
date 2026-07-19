import { useAuth } from "../../context/AuthContext";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import UnlockSubjectButton from "../core/UnlockSubjectButton";
import {
  buildPredictionGenerateDisabledMessage,
  canGeneratePredictionReport,
  shouldShowPredictionGenerateButton,
} from "../../utils/predictionAnalysis";
import PredictionGenerateAction from "./PredictionGenerateAction";

export default function PredictionFilterGenerateButton() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const {
    subject,
    analysis,
    isReportGenerating,
    handleGenerate,
    generateError,
    isRegenerateAction,
    previewLocked,
  } = usePredictionAnalysisGenerate();

  if (!subject || !shouldShowPredictionGenerateButton(analysis, { isAdmin })) {
    return null;
  }

  const eligibilityHint = buildPredictionGenerateDisabledMessage(analysis);

  return (
    <div className="global-filter-bar__prediction-footer">
      {previewLocked && (
        <UnlockSubjectButton className="global-filter-bar__prediction-unlock">
          Unlock full report
        </UnlockSubjectButton>
      )}
      {eligibilityHint ? (
        <p className="global-filter-bar__prediction-hint">{eligibilityHint}</p>
      ) : null}
      <PredictionGenerateAction
        className="global-filter-bar__prediction-actions"
        buttonClassName="global-filter-bar__prediction-btn"
        errorClassName="global-filter-bar__prediction-error"
        isRegenerate={isRegenerateAction}
        isReportGenerating={isReportGenerating}
        generateError={generateError}
        disabled={!canGeneratePredictionReport(analysis)}
        onGenerate={handleGenerate}
      />
    </div>
  );
}
