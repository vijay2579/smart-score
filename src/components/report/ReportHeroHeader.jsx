import { SparkleIcon } from "../icons";
import { PaperIcon, RepeatIcon, TopicIcon } from "../icons/sidebar";
import ReportStatPill from "./ReportStatPill";

const DASHBOARD_STATS = [
  { key: "totalQuestions", label: "Questions", icon: RepeatIcon, tone: "indigo" },
  { key: "totalMarks", label: "Total marks", icon: PaperIcon, tone: "blue" },
  { key: "repeatRate", label: "Repeats", icon: RepeatIcon, tone: "violet", suffix: "%" },
  { key: "uniqueTopics", label: "Topics", icon: TopicIcon, tone: "amber" },
];

function DashboardStatTile({ value, label, icon: Icon, tone }) {
  return (
    <div className={`dashboard-hub__stat dashboard-hub__stat--${tone}`}>
      <Icon className="dashboard-hub__stat-icon" aria-hidden="true" />
      <div className="dashboard-hub__stat-body">
        <span className="dashboard-hub__stat-value">{value}</span>
        <span className="dashboard-hub__stat-label">{label}</span>
      </div>
    </div>
  );
}

export default function ReportHeroHeader({
  enableSectionAnchors,
  outlook,
  aiReport,
  headline,
  analytics,
  isDashboard = false,
}) {
  if (isDashboard) {
    return (
      <header
        id={enableSectionAnchors ? "report-overview" : undefined}
        className="qs-report__hero qs-report__hero--dashboard"
      >
        <div className="qs-report__hero-row">
          <span className="dashboard-hub__badge">
            <SparkleIcon className="dashboard-hub__badge-icon" aria-hidden="true" />
            AI analytics report
          </span>
          {aiReport?.scoreOutlook && (
            <span className={`qs-report__outlook qs-report__outlook--${outlook.tone}`}>
              {outlook.label}
            </span>
          )}
        </div>
        <h2 className="dashboard-hub__title qs-report__headline">{headline}</h2>
        <div className="dashboard-hub__stats qs-report__stats" aria-label="Report totals">
          {DASHBOARD_STATS.map(({ key, label, icon, tone, suffix = "" }) => (
            <DashboardStatTile
              key={key}
              value={`${analytics[key]}${suffix}`}
              label={label}
              icon={icon}
              tone={tone}
            />
          ))}
        </div>
      </header>
    );
  }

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
