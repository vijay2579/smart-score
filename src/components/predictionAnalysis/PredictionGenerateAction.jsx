import AppButton from "../core/AppButton";
import Loader from "../core/Loader";

export default function PredictionGenerateAction({
  isRegenerate = false,
  isReportGenerating = false,
  generateError = null,
  onGenerate,
  disabled = false,
  disabledReason = null,
  className = "",
  buttonClassName = "",
  errorClassName = "pred-analysis-empty__error",
  disabledReasonClassName = "pred-analysis-empty__disabled-reason",
  fullWidth = false,
}) {
  const isDisabled = isReportGenerating || disabled;

  return (
    <div className={className}>
      {generateError && !isReportGenerating && (
        <p className={errorClassName} title={generateError}>
          Last run failed
        </p>
      )}
      <AppButton
        variant="primary"
        size="sm"
        onClick={onGenerate}
        disabled={isDisabled}
        fullWidth={fullWidth}
        className={buttonClassName}
      >
        {isReportGenerating ? (
          <span className="pred-analysis__generate-btn-inner">
            <Loader size="sm" label="" />
            {isRegenerate ? "Regenerating…" : "Generating…"}
          </span>
        ) : isRegenerate ? (
          "Regenerate predictions"
        ) : (
          "Generate predictions"
        )}
      </AppButton>
      {isDisabled && !isReportGenerating && disabledReason ? (
        <p className={disabledReasonClassName}>{disabledReason}</p>
      ) : null}
    </div>
  );
}
