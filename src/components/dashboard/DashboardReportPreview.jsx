import { useRef } from "react";
import { Link } from "react-router-dom";
import QuestionSetAnalyticsReport from "../core/QuestionSetAnalyticsReport";
import SearchQueryPanel from "../core/SearchQueryPanel";
import ReportSectionNav from "../report/ReportSectionNav";
import { DASHBOARD_SAMPLE_REPORT } from "../../data/dashboardReportDemo";
import { ROUTES, AI_INSIGHTS_NAV_LABEL } from "../../routes/paths";
import { REPORT_SECTION_IDS, buildReportSectionNav } from "../../utils/reportSectionNav";
import "../../styles/component/DashboardReportPreview.scss";
import "../../styles/component/ReportFrameCompact.scss";
import "../../styles/component/ReportQuestionList.scss";

const REPORT_SECTIONS = buildReportSectionNav({
  hasGuide: true,
});

export default function DashboardReportPreview() {
  const sample = DASHBOARD_SAMPLE_REPORT;
  const reportAreaRef = useRef(null);

  return (
    <div
      className="dashboard-report-preview"
      aria-label="Sample AI analytics report"
      data-tour="dashboard-ai-insights"
    >
      <header className="dashboard-report-preview__intro">
        <p className="dashboard-report-preview__intro-eyebrow">Preview</p>
        <h2 className="dashboard-report-preview__intro-title">
          This is how AI turns your syllabus into actionable insights — so you can{" "}
          <span className="dashboard-report-preview__intro-highlight">
            score more marks in internals and semester exams
          </span>
        </h2>
        <p className="dashboard-report-preview__intro-text">
          When you search syllabus content in{" "}
          <Link to={ROUTES.syllabusSearch} className="dashboard-report-preview__intro-link">
            {AI_INSIGHTS_NAV_LABEL}
          </Link>
          , Smart Score matches exam questions and generates a full analytics report — priorities,
          time plans, topic breakdowns, and study guidance like the sample below.
        </p>
      </header>

      <div className="dashboard-report-preview__head">
        <div className="dashboard-report-preview__head-copy">
          <span className="dashboard-report-preview__eyebrow">Sample report</span>
          <span className="dashboard-report-preview__subject">{sample.subjectName}</span>
        </div>
        <Link to={ROUTES.syllabusSearch} className="dashboard-report-preview__cta">
          Try {AI_INSIGHTS_NAV_LABEL} →
        </Link>
      </div>

      <div ref={reportAreaRef} className="dashboard-report-preview__report-area report-with-section-nav report-frame--compact">
        <ReportSectionNav
          containerRef={reportAreaRef}
          sections={REPORT_SECTIONS}
          tourId="dashboard-section-picker"
        />

        <div className="dashboard-report-preview__frame report-frame--compact__frame">
              <div className="report-frame--compact__query-wrap">
                <SearchQueryPanel
                  sectionId={REPORT_SECTION_IDS.query}
                  syllabusText={sample.syllabusText}
              subjectName={sample.subjectName}
              meta={sample.queryMeta}
              className="report-frame--compact__query"
            />
          </div>

          <QuestionSetAnalyticsReport
            variant="dashboard"
            questions={sample.questions}
            aiReport={sample.aiReport}
            subjectLabel={sample.subjectName}
            className="report-frame--compact__report"
          />
        </div>
      </div>
    </div>
  );
}
