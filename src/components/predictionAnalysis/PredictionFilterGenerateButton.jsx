import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";

export default function PredictionFilterGenerateButton() {
  const { subject, analysis, isReportGenerating, handleGenerate, aiReady, generateError } =
    usePredictionAnalysisGenerate();

  if (!subject || !analysis?.eligible) return null;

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
            {aiReady ? "Regenerating…" : "Generating…"}
          </span>
        ) : aiReady ? (
          "Regenerate report"
        ) : (
          "Generate report"
        )}
      </AppButton>
    </div>
  );
}
