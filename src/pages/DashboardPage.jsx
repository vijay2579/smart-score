import { lazy, Suspense } from "react";
import TakeTourButton from "../components/core/TakeTourButton";
import { AI_INSIGHTS_NAV_LABEL } from "../routes/paths";
import { PAGE_SHELL } from "../styles/ui";
import "../styles/component/Dashboard.scss";

const DashboardReportPreview = lazy(() => import("../components/dashboard/DashboardReportPreview"));

const AI_INSIGHTS_SECTION = {
  key: AI_INSIGHTS_NAV_LABEL,
  detail: "Paste syllabus → matched questions + full analytics report",
};

export default function DashboardPage() {
  return (
    <div className={`dashboard ${PAGE_SHELL}`}>
      <section
        className="dashboard-toolkit dashboard-toolkit--insights-only"
        aria-label={AI_INSIGHTS_NAV_LABEL}
        data-tour="dashboard-toolkit"
      >
        <div className="dashboard-toolkit__header">
          <p className="dashboard-toolkit__label dashboard-toolkit__label--internal">
            <span className="dashboard-toolkit__label-key">{AI_INSIGHTS_SECTION.key}</span>
            <span className="dashboard-toolkit__label-sep" aria-hidden="true">·</span>
            <span className="dashboard-toolkit__label-detail">{AI_INSIGHTS_SECTION.detail}</span>
          </p>
          <TakeTourButton className="dashboard-toolkit__tour" />
        </div>
        <Suspense fallback={<div className="dashboard-report-preview dashboard-report-preview--loading">Loading sample report…</div>}>
          <DashboardReportPreview />
        </Suspense>
      </section>
    </div>
  );
}
