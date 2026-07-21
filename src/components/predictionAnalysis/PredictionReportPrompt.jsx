import { SparkleIcon } from "../icons";

export default function PredictionReportPrompt({
  tone = "violet",
  badge = "AI report",
  title,
  message,
  children = null,
  className = "",
}) {
  return (
    <div className={`pred-report-prompt pred-report-prompt--${tone} ${className}`.trim()} role="status">
      <div className="pred-report-prompt__copy">
        <span className="pred-report-prompt__badge">
          <SparkleIcon className="pred-report-prompt__badge-icon" aria-hidden="true" />
          {badge}
        </span>
        {title ? <p className="pred-report-prompt__title">{title}</p> : null}
        <p className="pred-report-prompt__message">{message}</p>
      </div>
      {children ? <div className="pred-report-prompt__actions">{children}</div> : null}
    </div>
  );
}
