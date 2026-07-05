import { SparkleIcon } from "../icons";
import { replaceQuestionIdsInText } from "../../utils/questionContent";
import ReportStatPill from "./ReportStatPill";

export default function ReportHeroHeader({
  isDashboard,
  outlook,
  aiReport,
  headline,
  summary,
  analytics,
  extractedTopics,
  extractedKeywords,
  questionLabels,
}) {
  return (
    <header id={isDashboard ? "report-overview" : undefined} className="qs-report__hero">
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
      <p className="qs-report__summary">{replaceQuestionIdsInText(summary, questionLabels)}</p>
      <div className="qs-report__stats">
        <ReportStatPill value={analytics.totalQuestions} label="Questions" />
        <ReportStatPill value={analytics.totalMarks} label="Total marks" />
        <ReportStatPill value={`${analytics.repeatRate}%`} label="Repeats" />
        <ReportStatPill value={analytics.uniqueTopics} label="Topics" />
      </div>
      {(extractedTopics.length > 0 || extractedKeywords.length > 0) && (
        <div className="qs-report__terms">
          {extractedTopics.length > 0 && (
            <p>
              <strong>Topics:</strong> {extractedTopics.slice(0, 8).join(" · ")}
            </p>
          )}
          {extractedKeywords.length > 0 && (
            <p>
              <strong>Keywords:</strong> {extractedKeywords.slice(0, 8).join(" · ")}
            </p>
          )}
        </div>
      )}
    </header>
  );
}
