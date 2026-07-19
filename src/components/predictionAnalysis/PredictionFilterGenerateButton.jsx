import { useAuth } from "../../context/AuthContext";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import { shouldShowPredictionGenerateButton } from "../../utils/predictionAnalysis";
import PredictionGenerateAction from "./PredictionGenerateAction";

export default function PredictionFilterGenerateButton() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { subject, analysis, isReportGenerating, handleGenerate, aiReady, generateError } =
    usePredictionAnalysisGenerate();

  if (!subject || !shouldShowPredictionGenerateButton(analysis, { isAdmin })) return null;

  return (
    <PredictionGenerateAction
      className="global-filter-bar__prediction-footer"
      buttonClassName="global-filter-bar__prediction-btn"
      errorClassName="global-filter-bar__prediction-error"
      isRegenerate={aiReady && isAdmin}
      isReportGenerating={isReportGenerating}
      generateError={generateError}
      onGenerate={handleGenerate}
    />
  );
}
