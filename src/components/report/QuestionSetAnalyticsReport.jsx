import MatchedQuestionsSection from "./MatchedQuestionsSection";
import PriorityQuestionsPanel from "./PriorityQuestionsPanel";
import ReportBreakdownCharts from "./ReportBreakdownCharts";
import ReportHeroHeader from "./ReportHeroHeader";
import useQuestionSetReportData from "./useQuestionSetReportData";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

const MAX_REPORT_QUESTIONS = 40;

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
  const showFullReport = !previewLocked;
  const reportQuestions = questions.slice(0, MAX_REPORT_QUESTIONS);
  const { analytics, priorityTiers, outlook, headline } = useQuestionSetReportData({
    questions: reportQuestions,
    aiReport,
    subjectLabel,
  });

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
              questions={reportQuestions}
              sectionId={enableSectionAnchors ? "report-priority" : undefined}
            />
          ) : (
            <PriorityQuestionsPanel
              priorityTiers={priorityTiers}
              questions={reportQuestions}
              sectionId={enableSectionAnchors ? "report-priority" : undefined}
            />
          )}
        </>
      )}
    </section>
  );
}
