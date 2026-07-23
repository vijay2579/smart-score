import CoveragePanel from "./CoveragePanel";
import MatchedQuestionsSection from "./MatchedQuestionsSection";
import PriorityQuestionsPanel from "./PriorityQuestionsPanel";
import ReportBreakdownCharts from "./ReportBreakdownCharts";
import ReportHeroHeader from "./ReportHeroHeader";
import useQuestionSetReportData from "./useQuestionSetReportData";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  subjectLabel = "",
  className = "",
  variant = "full",
  previewLocked = false,
}) {
  const isPreview = variant === "preview";
  const isDashboard = variant === "dashboard";
  const enableSectionAnchors = !isPreview;
  const showCoverage = previewLocked || !isPreview;
  const showFullReport = !previewLocked;
  const {
    analytics,
    priorityTiers,
    outlook,
    timeBudget,
    coverageSimulator,
    aiPrioritiesById,
    headline,
  } = useQuestionSetReportData({ questions, aiReport, subjectLabel });

  if (analytics.totalQuestions === 0) return null;

  return (
    <section
      className={`qs-report${isPreview ? " qs-report--preview" : ""}${isDashboard ? " qs-report--dashboard" : ""}${previewLocked ? " qs-report--paywall-preview" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Question set analytics report"
    >
      <ReportHeroHeader
        enableSectionAnchors={enableSectionAnchors}
        outlook={outlook}
        aiReport={aiReport}
        headline={headline}
        analytics={analytics}
        isDashboard={isDashboard}
      />

      {showCoverage && (
        <CoveragePanel
          coverageSimulator={coverageSimulator}
          sectionId={enableSectionAnchors ? "report-coverage" : undefined}
          className={isDashboard || previewLocked ? "qs-report__section--after-hero" : ""}
        />
      )}

      {showFullReport && (
        <>
          <ReportBreakdownCharts
            marksBreakdown={analytics.marksBreakdown}
            typeBreakdown={analytics.typeBreakdown}
            topicBreakdown={analytics.topicBreakdown}
            sectionId={enableSectionAnchors ? "report-breakdown" : undefined}
          />

          {isDashboard ? (
            <MatchedQuestionsSection
              priorityTiers={priorityTiers}
              questions={questions}
              aiPrioritiesById={aiPrioritiesById}
              sectionId={enableSectionAnchors ? "report-priority" : undefined}
            />
          ) : (
            <PriorityQuestionsPanel
              priorityTiers={priorityTiers}
              timeBudget={timeBudget}
              questions={questions}
              aiPrioritiesById={aiPrioritiesById}
              sectionId={enableSectionAnchors ? "report-priority" : undefined}
            />
          )}
        </>
      )}
    </section>
  );
}
