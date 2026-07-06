import CoveragePanel from "./CoveragePanel";
import GuideTabsPanel from "./GuideTabsPanel";
import MatchedQuestionsSection from "./MatchedQuestionsSection";
import PriorityQuestionsPanel from "./PriorityQuestionsPanel";
import ReportBreakdownCharts from "./ReportBreakdownCharts";
import ReportHeroHeader from "./ReportHeroHeader";
import ReportTimeCrunchSection from "./ReportTimeCrunchSection";
import StudyPlansPanel from "./StudyPlansPanel";
import useQuestionSetReportData from "./useQuestionSetReportData";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  subjectLabel = "",
  className = "",
  variant = "full",
}) {
  const isPreview = variant === "preview";
  const isDashboard = variant === "dashboard";
  const enableSectionAnchors = !isPreview;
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
    timeCrunchLine,
  } = useQuestionSetReportData({ questions, aiReport, subjectLabel });

  if (analytics.totalQuestions === 0) return null;

  return (
    <section
      className={`qs-report${isPreview ? " qs-report--preview" : ""}${isDashboard ? " qs-report--dashboard" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Question set analytics report"
    >
      <ReportHeroHeader
        enableSectionAnchors={enableSectionAnchors}
        outlook={outlook}
        aiReport={aiReport}
        headline={headline}
        analytics={analytics}
      />

      {!isPreview && (
        <CoveragePanel
          coverageSimulator={coverageSimulator}
          sectionId={enableSectionAnchors ? "report-coverage" : undefined}
          className={isDashboard ? "qs-report__section--after-hero" : ""}
        />
      )}

      <ReportTimeCrunchSection
        timeCrunchLine={timeCrunchLine}
        timeBudget={timeBudget}
        questionLabels={questionLabels}
        sectionId={enableSectionAnchors ? "report-time" : undefined}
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

      <ReportBreakdownCharts
        marksBreakdown={analytics.marksBreakdown}
        typeBreakdown={analytics.typeBreakdown}
        topicBreakdown={analytics.topicBreakdown}
        sectionId={enableSectionAnchors ? "report-breakdown" : undefined}
      />

      {!isPreview && (
        <StudyPlansPanel
          studyPlans={studyPlans}
          questionLabels={questionLabels}
          sectionId={enableSectionAnchors ? "report-plans" : undefined}
        />
      )}

      {guidePanels.length > 0 && (
        <GuideTabsPanel panels={guidePanels} sectionId={enableSectionAnchors ? "report-guide" : undefined} />
      )}
    </section>
  );
}
