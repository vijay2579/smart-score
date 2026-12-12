import { useCallback, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AppButton from "../components/core/AppButton";
import ConfirmDialog from "../components/core/ConfirmDialog";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionSetAnalyticsReport from "../components/core/QuestionSetAnalyticsReport";
import SearchQueryPanel from "../components/core/SearchQueryPanel";
import SubjectPaywall from "../components/core/SubjectPaywall";
import ReportSectionNav from "../components/report/ReportSectionNav";
import { useAuth } from "../context/AuthContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { INSIGHTS_TITLE, ROUTES } from "../routes/paths";
import { useDeleteMySearchInsightMutation, useGetSearchInsightByIdQuery } from "../store/contentApi";
import { daysUntil, formatDate } from "../utils/date";
import { REPORT_SECTION_IDS, buildReportSectionNav } from "../utils/reportSectionNav";
import { subjectDisplayName } from "../utils/subjectDisplay";
import { EMPTY_STATE } from "../styles/ui";
import "../styles/component/DashboardOverview.scss";
import "../styles/component/InsightsPage.scss";
import "../styles/component/ReportFrameCompact.scss";
import "../styles/component/ReportQuestionList.scss";

const PAYWALL_TITLE = (subject) => `Unlock full AI reports for ${subjectDisplayName(subject)}`;

const PAYWALL_DESCRIPTION =
  "See priority questions, coverage, and breakdown charts for this subject.";

function buildInsightSubject(report) {
  if (!report?.subjectId) return null;
  return {
    id: report.subjectId,
    full_name: report.subjectName,
    canonical_name: report.subjectName,
  };
}

export default function InsightReportPage() {
  const { reportId } = useParams();
  const { user, profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const navigate = useNavigate();
  const { paymentsEnabled } = usePaywallSettings();
  const reportContainerRef = useRef(null);
  const [deleteMySearchInsight, { isLoading: isDeleting }] = useDeleteMySearchInsightMutation();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const { data: report, isLoading, error } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId },
    { skip: !user?.id || !reportId },
  );

  const insightSubject = useMemo(() => buildInsightSubject(report), [report]);
  const {
    hasAccess,
    isPaidSubject,
    pricing,
    isLoading: accessLoading,
  } = useSubjectAccess(report?.subjectId);

  const previewLocked = Boolean(
    report && paymentsEnabled && isPaidSubject && !hasAccess && !isAdmin,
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
        paywallPreview: previewLocked,
      }),
    [previewLocked],
  );

  const revealPaywall = useCallback(() => {
    document.getElementById(REPORT_SECTION_IDS.paywall)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, []);

  async function handleDeleteReport() {
    try {
      await deleteMySearchInsight({ reportId }).unwrap();
      navigate(ROUTES.insights, { replace: true });
    } catch (deleteRequestError) {
      setDeleteError(deleteRequestError?.data?.message || deleteRequestError?.message || "Could not remove this report. Please try again.");
      setShowDeleteDialog(false);
    }
  }

  return (
    <PageShell>
      <div className="insights-page insights-page--detail">
        <div className="insights-page__detail-actions">
          <Link to={ROUTES.insights} className="insights-page__back">
            ← Back to {INSIGHTS_TITLE}
          </Link>
          {report && (
            <AppButton type="button" variant="danger" size="sm" onClick={() => setShowDeleteDialog(true)}>
              Remove report
            </AppButton>
          )}
        </div>
        {deleteError && <p className="insights-page__delete-error" role="alert">{deleteError}</p>}

        {isLoading && (
          <div className="insights-page__loader">
            <Loader label="Loading report…" size="md" />
          </div>
        )}

        {errorMessage && !isLoading && (
          <div className={EMPTY_STATE}>
            <p>{errorMessage}</p>
            <p className="insights-page__empty-hint">
              Predicted Questions Reports expire after 30 days. Run a new search to generate a fresh one.
            </p>
          </div>
        )}

        {!isLoading && report && (
          <div className="dashboard-overview insights-page__report-shell">
            <section
              ref={reportContainerRef}
              className="dashboard-hub insights-page__report-frame report-with-section-nav report-frame--compact"
              aria-label="AI insights report"
            >
              <ReportSectionNav
                containerRef={reportContainerRef}
                sections={reportSections}
                onLockedSectionClick={previewLocked ? revealPaywall : undefined}
              />

              <div className="report-frame--compact__frame">
                <header className="dashboard-hub__intro report-frame--compact__query-wrap">
                  <SearchQueryPanel
                    sectionId={REPORT_SECTION_IDS.query}
                    syllabusText={report.syllabusText}
                    subjectName={report.subjectName}
                    meta={reportMeta}
                    className="report-frame--compact__query"
                  />
                </header>

                <div className="dashboard-hub__spotlight">
                  <QuestionSetAnalyticsReport
                    variant="dashboard"
                    previewLocked={previewLocked}
                    questions={report.questions}
                    aiReport={report.aiReport}
                    subjectLabel={report.subjectName}
                    className="report-frame--compact__report"
                  />

                  {report.questions.length === 0 && (
                    <div className={EMPTY_STATE}>No questions were saved in this report.</div>
                  )}

                  {previewLocked && insightSubject && !accessLoading && (
                    <div
                      id={REPORT_SECTION_IDS.paywall}
                      className="insights-page__report-paywall"
                    >
                      <SubjectPaywall
                        subject={insightSubject}
                        pricing={pricing}
                        variant="preview"
                        title={PAYWALL_TITLE(insightSubject)}
                        description={PAYWALL_DESCRIPTION}
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
        {showDeleteDialog && (
          <ConfirmDialog
            title="Remove this predicted questions report?"
            message="This permanently removes the saved report. You can generate a new report later."
            confirmLabel="Remove report"
            danger
            loading={isDeleting}
            onCancel={() => setShowDeleteDialog(false)}
            onConfirm={handleDeleteReport}
          />
        )}
      </div>
    </PageShell>
  );
}
