import { useAuth } from "../../context/AuthContext";
import usePredictionAnalysisGenerate from "../../hooks/usePredictionAnalysisGenerate";
import {
  buildPredictionGeneratePromptMessage,
  shouldShowPredictionGenerateButton,
} from "../../utils/predictionAnalysis";
import PredictionGenerateAction from "./PredictionGenerateAction";

export default function PredictionGeneratePromptPanel({ analysis, generateError }) {
  const { profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { handleGenerate, isReportGenerating, aiReady } = usePredictionAnalysisGenerate();
  const showAction = shouldShowPredictionGenerateButton(analysis, { isAdmin });
  const message = buildPredictionGeneratePromptMessage(analysis, {
    generateError,
    placement: "inline",
  });

  if (!message) return null;

  return (
    <div className="pred-analysis-empty">
      <p className="pred-analysis-empty__message">{message}</p>
      {showAction && (
        <PredictionGenerateAction
          className="pred-analysis-empty__actions"
          isRegenerate={aiReady && isAdmin}
          isReportGenerating={isReportGenerating}
          generateError={generateError}
          onGenerate={handleGenerate}
        />
      )}
    </div>
  );
}
