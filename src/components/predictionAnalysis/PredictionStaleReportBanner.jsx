import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import { buildPredictionStaleReportMessage } from "../../utils/predictionAnalysis";
import PredictionGenerateAction from "./PredictionGenerateAction";

export default function PredictionStaleReportBanner({ analysis }) {
  const message = buildPredictionStaleReportMessage(analysis);
  const { handleGenerate, isReportGenerating, generateError, isRegenerateAction } =
    usePredictionAnalysisGenerate();

  if (!message) return null;

  return (
    <div className="pred-stale-report-banner" role="status">
      <p className="pred-stale-report-banner__message">{message}</p>
      <PredictionGenerateAction
        className="pred-stale-report-banner__actions"
        buttonClassName="pred-stale-report-banner__btn"
        isRegenerate={isRegenerateAction}
        isReportGenerating={isReportGenerating}
        generateError={generateError}
        onGenerate={handleGenerate}
      />
    </div>
  );
}
