import ModuleGroupedQuestionList from "./ModuleGroupedQuestionList";
import ReportBreakdownCharts from "./ReportBreakdownCharts";
import ReportHeroHeader from "./ReportHeroHeader";
import useQuestionSetReportData from "./useQuestionSetReportData";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

const MAX_REPORT_QUESTIONS = 40;

export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  subjectLabel = "",
  subjectId = null,
  className = "",
  variant = "full",
  previewLocked = false,
}) {
  const isPreview = variant === "preview";
  const isModulesOnly = variant === "modules";
  const isDashboard = variant === "dashboard";
  const enableSectionAnchors = !isPreview;
  const showFullReport = !previewLocked;
  const reportQuestions = questions.slice(0, previewLocked ? 6 : MAX_REPORT_QUESTIONS);
  const { analytics, outlook, headline } = useQuestionSetReportData({
    questions: reportQuestions,
    aiReport,
    subjectLabel,
  });

  if (isModulesOnly) {
    return (
      <section
        className={`qs-report qs-report--modules-only${className ? ` ${className}` : ""}`}
        aria-label="Questions by module"
      >
        <ModuleGroupedQuestionList questions={reportQuestions} subjectId={subjectId} />
      </section>
    );
  }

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

          <section
            id={enableSectionAnchors ? "report-priority" : undefined}
            className="qs-report__section qs-report__section--wide"
            aria-label="Questions by module"
          >
            <h3 className="qs-report__section-title">Questions by module</h3>
            <ModuleGroupedQuestionList questions={reportQuestions} subjectId={subjectId} />
          </section>
        </>
      )}
    </section>
  );
}
