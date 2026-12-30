import { useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import AppButton from "../components/core/AppButton";
import ConfirmDialog from "../components/core/ConfirmDialog";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionSetAnalyticsReport from "../components/core/QuestionSetAnalyticsReport";
import ReportPdfActions from "../components/report/ReportPdfActions";
import ShareReportDialog from "../components/report/ShareReportDialog";
import SearchQueryPanel from "../components/core/SearchQueryPanel";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useAuth } from "../context/AuthContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { INSIGHTS_TITLE, ROUTES } from "../routes/paths";
import { useDeleteMySearchInsightMutation, useGetReportShareSettingsQuery, useGetSearchInsightByIdQuery } from "../store/contentApi";
import { useToast } from "../context/ToastContext";
import { daysUntil, formatDate } from "../utils/date";
import { REPORT_SECTION_IDS } from "../utils/reportSectionNav";
import { revokeReportShareLink } from "../utils/reportShare";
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
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [isStoppingShare, setIsStoppingShare] = useState(false);
  const { showToast } = useToast();
  const { data: reportShareSettings } = useGetReportShareSettingsQuery();
  const [deleteError, setDeleteError] = useState("");
  const { data: report, isLoading, error, refetch } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId },
    { skip: !user?.id || !reportId, refetchOnMountOrArgChange: true },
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
        report.keptWhileShared
          ? "No expiry while shared"
          : daysLeft != null
          ? daysLeft === 0
            ? "expires today"
            : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  async function handleDeleteReport() {
    try {
      await deleteMySearchInsight({ reportId }).unwrap();
      navigate(ROUTES.insights, { replace: true });
    } catch (deleteRequestError) {
      setDeleteError(deleteRequestError?.data?.message || deleteRequestError?.message || "Could not remove this report. Please try again.");
      setShowDeleteDialog(false);
    }
  }

  async function handleStopSharing() {
    setIsStoppingShare(true);
    try {
      await revokeReportShareLink(reportId);
      showToast("Sharing stopped. The old link no longer works.");
      navigate(ROUTES.insights);
    } catch (shareError) {
      showToast(shareError.message || "Could not stop sharing.", { type: "error" });
    } finally {
      setIsStoppingShare(false);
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
            <div className="insights-page__detail-action-row">
              <AppButton type="button" variant="primary" size="sm" onClick={() => {
                  if (!isAdmin && reportShareSettings && !reportShareSettings.enabled) {
                    showToast("Sharing report links is turned off right now. Please try again later.", { type: "error" });
                    return;
                  }
                  setShowShareDialog(true);
                }}>
                Share questions
              </AppButton>
              {report.keptWhileShared && (
                <AppButton type="button" variant="secondary" size="sm" disabled={isStoppingShare} onClick={handleStopSharing}>
                  {isStoppingShare ? "Stopping…" : "Stop sharing"}
                </AppButton>
              )}
              <AppButton type="button" variant="danger" size="sm" onClick={() => setShowDeleteDialog(true)}>
                Remove report
              </AppButton>
            </div>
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
              Unshared reports expire after 30 days. Actively shared reports remain available until sharing stops or the report is removed.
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

                {!previewLocked && report.questions?.length > 0 && (
                  <ReportPdfActions subjectName={report.subjectName} questions={report.questions} />
                )}

                <div className="dashboard-hub__spotlight">
                  <QuestionSetAnalyticsReport
                    variant="modules"
                    previewLocked={previewLocked}
                    questions={report.questions}
                    aiReport={report.aiReport}
                    subjectLabel={report.subjectName}
                    subjectId={report.subjectId}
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
        {showShareDialog && report && (
          <ShareReportDialog reportId={report.id} onClose={() => { setShowShareDialog(false); refetch(); }} />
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
