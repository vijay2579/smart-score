import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import { useAuth } from "../../context/AuthContext";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import { shouldShowPredictionGenerateButton } from "../../utils/predictionAnalysis";

export default function PredictionFilterGenerateButton() {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { subject, analysis, isReportGenerating, handleGenerate, aiReady, generateError } =
    usePredictionAnalysisGenerate();

  if (!subject || !shouldShowPredictionGenerateButton(analysis, { isAdmin })) return null;

  const isRegenerate = aiReady && isAdmin;

  return (
    <div className="global-filter-bar__prediction-footer">
      {generateError && !isReportGenerating && (
        <p className="global-filter-bar__prediction-error" title={generateError}>
          Last run failed
        </p>
      )}
      <AppButton
        variant="primary"
        size="sm"
        onClick={handleGenerate}
        disabled={isReportGenerating}
        className="global-filter-bar__prediction-btn"
      >
        {isReportGenerating ? (
          <span className="pred-analysis__generate-btn-inner">
            <Loader size="sm" label="" />
            {isRegenerate ? "Regenerating…" : "Generating…"}
          </span>
        ) : isRegenerate ? (
          "Regenerate report"
        ) : (
          "Generate report"
        )}
      </AppButton>
    </div>
  );
}
