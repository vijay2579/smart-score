import ReportMatchedQuestions from "../core/ReportMatchedQuestions";
import CoveragePanel from "./CoveragePanel";
import GuideTabsPanel from "./GuideTabsPanel";
import PriorityQuestionList from "./PriorityQuestionList";
import ReportBreakdownCharts from "./ReportBreakdownCharts";
import ReportHeroHeader from "./ReportHeroHeader";
import ReportTimeCrunchSection from "./ReportTimeCrunchSection";
import StudyPlansPanel from "./StudyPlansPanel";
import useQuestionSetReportData from "./useQuestionSetReportData";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  extractedTopics = [],
  extractedKeywords = [],
  subjectLabel = "",
  className = "",
  showMatchedQuestions = true,
  variant = "full",
}) {
  const isPreview = variant === "preview";
  const isDashboard = variant === "dashboard";
  const {
    analytics,
    priorityTiers,
    outlook,
    timeBudget,
    coverageSimulator,
    studyPlans,
    questionLabels,
    aiPrioritiesById,
    guidePanels,
    headline,
    summary,
    timeCrunchLine,
  } = useQuestionSetReportData({ questions, aiReport, subjectLabel });

  if (analytics.totalQuestions === 0) return null;

  return (
    <section
      className={`qs-report${isPreview ? " qs-report--preview" : ""}${isDashboard ? " qs-report--dashboard" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Question set analytics report"
    >
      <ReportHeroHeader
        isDashboard={isDashboard}
        outlook={outlook}
        aiReport={aiReport}
        headline={headline}
        summary={summary}
        analytics={analytics}
        extractedTopics={extractedTopics}
        extractedKeywords={extractedKeywords}
        questionLabels={questionLabels}
      />

      {!isPreview && (
        <CoveragePanel
          coverageSimulator={coverageSimulator}
          sectionId={isDashboard ? "report-coverage" : undefined}
          className={isDashboard ? "qs-report__section--after-hero" : ""}
        />
      )}

      <ReportTimeCrunchSection
        timeCrunchLine={timeCrunchLine}
        timeBudget={timeBudget}
        priorityTiers={priorityTiers}
        questionLabels={questionLabels}
        sectionId={isDashboard ? "report-time" : undefined}
      />

      <div id={isDashboard ? "report-priority" : undefined} className="qs-report__priority-columns">
        <PriorityQuestionList tier="high" items={priorityTiers.high} questionLabels={questionLabels} />
        <PriorityQuestionList tier="medium" items={priorityTiers.medium} questionLabels={questionLabels} />
        <PriorityQuestionList tier="low" items={priorityTiers.low} questionLabels={questionLabels} />
      </div>

      <ReportBreakdownCharts
        marksBreakdown={analytics.marksBreakdown}
        typeBreakdown={analytics.typeBreakdown}
        topicBreakdown={analytics.topicBreakdown}
        sectionId={isDashboard ? "report-breakdown" : undefined}
      />

      {!isPreview && (
        <StudyPlansPanel
          studyPlans={studyPlans}
          questionLabels={questionLabels}
          sectionId={isDashboard ? "report-plans" : undefined}
        />
      )}

      {guidePanels.length > 0 && (
        <GuideTabsPanel panels={guidePanels} sectionId={isDashboard ? "report-guide" : undefined} />
      )}

      {showMatchedQuestions && (
        <div id={isDashboard ? "report-questions" : undefined}>
          <ReportMatchedQuestions
            questions={questions}
            priorityTiers={priorityTiers}
            aiPrioritiesById={aiPrioritiesById}
          />
        </div>
      )}
    </section>
  );
}
