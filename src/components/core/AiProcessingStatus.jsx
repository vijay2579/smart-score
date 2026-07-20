import { SparkleIcon } from "../icons";
import Loader from "./Loader";

/**
 * Transparent, on-brand "AI is working" status shown inline while a
 * prediction/model-papers result is being fetched or generated. Reused by
 * both must-prepare-page sections (proof strip + question list) so the
 * loading experience matches everywhere it appears.
 */
export default function AiProcessingStatus({
  title = "AI is processing your results",
  message = "Report will be ready in under 30 seconds.",
  className = "",
}) {
  return (
    <div className={`ai-processing-status ${className}`.trim()} role="status" aria-live="polite">
      <span className="ai-processing-status__glow" aria-hidden="true" />
      <Loader size="sm" className="ai-processing-status__loader" />
      <p className="ai-processing-status__text">
        <span className="ai-processing-status__title">
          <SparkleIcon className="ai-processing-status__icon" aria-hidden="true" />
          {title}
        </span>
        <span className="ai-processing-status__message">{message}</span>
      </p>
    </div>
  );
}
