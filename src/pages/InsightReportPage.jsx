import { useMemo, useRef } from "react";
import { Link, useParams } from "react-router-dom";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionSetAnalyticsReport from "../components/core/QuestionSetAnalyticsReport";
import SearchQueryPanel from "../components/core/SearchQueryPanel";
import ReportSectionNav from "../components/report/ReportSectionNav";
import { useAuth } from "../context/AuthContext";
import { INSIGHTS_TITLE, ROUTES } from "../routes/paths";
import { useGetSearchInsightByIdQuery } from "../store/contentApi";
import { daysUntil, formatDate } from "../utils/date";
import { REPORT_SECTION_IDS, buildReportSectionNav } from "../utils/reportSectionNav";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/InsightsPage.scss";
import "../styles/component/ReportFrameCompact.scss";
import "../styles/component/ReportQuestionList.scss";

export default function InsightReportPage() {
  const { reportId } = useParams();
  const { user } = useAuth();
  const reportContainerRef = useRef(null);
  const { data: report, isLoading, error } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId },
    { skip: !user?.id || !reportId },
  );

  const errorMessage =
    error?.message || (error ? "Couldn't load this report." : null);
  const daysLeft = report ? daysUntil(report.expiresAt) : null;

  const reportMeta = report
    ? [
        formatDate(report.createdAt),
        daysLeft != null
          ? daysLeft === 0
            ? "expires today"
            : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const reportSections = useMemo(
    () =>
      buildReportSectionNav({
        hasGuide: Boolean(report?.aiReport),
      }),
    [report?.aiReport],
  );

  return (
    <PageShell>
      <div className="insights-page insights-page--detail">
        <Link to={ROUTES.insights} className="insights-page__back">
          ← Back to {INSIGHTS_TITLE}
        </Link>

        {isLoading && (
          <div className="insights-page__loader">
            <Loader label="Loading report…" size="md" />
          </div>
        )}

        {errorMessage && !isLoading && (
          <div className={EMPTY_STATE}>
            <p>{errorMessage}</p>
            <p className="insights-page__empty-hint">
              Reports expire after 7 days. Run a new search to generate a fresh one.
            </p>
          </div>
        )}

        {!isLoading && report && (
          <div
            ref={reportContainerRef}
            className="insights-page__report-frame report-with-section-nav report-frame--compact"
          >
            <ReportSectionNav containerRef={reportContainerRef} sections={reportSections} />

            <div className="report-frame--compact__frame">
              <div className="report-frame--compact__query-wrap">
                <SearchQueryPanel
                  sectionId={REPORT_SECTION_IDS.query}
                  syllabusText={report.syllabusText}
                  subjectName={report.subjectName}
                  meta={reportMeta}
                  className="report-frame--compact__query"
                />
              </div>

              <QuestionSetAnalyticsReport
                variant="dashboard"
                questions={report.questions}
                aiReport={report.aiReport}
                subjectLabel={report.subjectName}
                className="report-frame--compact__report"
              />

              {report.questions.length === 0 && (
                <div className={EMPTY_STATE}>No questions were saved in this report.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </PageShell>
  );
}
