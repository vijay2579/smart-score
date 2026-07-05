import { SparkleIcon } from "../icons";
import ReportStatPill from "./ReportStatPill";

export default function ReportHeroHeader({
  enableSectionAnchors,
  outlook,
  aiReport,
  headline,
  analytics,
}) {
  return (
    <header id={enableSectionAnchors ? "report-overview" : undefined} className="qs-report__hero">
      <div className="qs-report__hero-row">
        <span className="qs-report__badge">
          <SparkleIcon className="qs-report__badge-icon" />
          AI analytics report
        </span>
        {aiReport?.scoreOutlook && (
          <span className={`qs-report__outlook qs-report__outlook--${outlook.tone}`}>
            {outlook.label}
          </span>
        )}
      </div>
      <h2 className="qs-report__headline">{headline}</h2>
      <div className="qs-report__stats">
        <ReportStatPill value={analytics.totalQuestions} label="Questions" />
        <ReportStatPill value={analytics.totalMarks} label="Total marks" />
        <ReportStatPill value={`${analytics.repeatRate}%`} label="Repeats" />
        <ReportStatPill value={analytics.uniqueTopics} label="Topics" />
      </div>
    </header>
  );
}
