import { useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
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

const PUBLIC_REPORT_FEATURES = [
  { label: "Must-do list", detail: "High / medium / low priority questions" },
  { label: "Coverage map", detail: "How much exam you cover with less study" },
  { label: "Breakdown", detail: "Marks, types, and topics in your set" },
];

function buildInsightSubject(report) {
  if (!report?.subjectId) return null;
  return {
    id: report.subjectId,
    full_name: report.subjectName,
    canonical_name: report.subjectName,
  };
}

function PublicInsightReportPage() {
  const location = useLocation();
  const signInPath = `${ROUTES.signIn}?next=${encodeURIComponent(`${location.pathname}${location.search}${location.hash}`)}`;

  return (
    <PageShell>
      <main data-testid="public-insight-report-page" className="insights-page insights-page--detail">
        <div className="insights-page__detail-actions">
          <Link to={ROUTES.insights} className="insights-page__back">
            ← Back to {INSIGHTS_TITLE}
          </Link>
        </div>

        <header className="insights-page__hero">
          <span className="insights-page__accent" aria-hidden="true" />
          <div>
            <p className="insights-page__eyebrow">AI study report</p>
            <h1 className="insights-page__title">Predicted Questions report</h1>
            <p className="insights-page__lead">
              A saved report brings your syllabus search together with a focused revision plan. The report address is personal, so its questions and subject details are only shown after you sign in to the owning account.
            </p>
          </div>
          <div className="insights-page__features" aria-label="What each report includes">
            {PUBLIC_REPORT_FEATURES.map((feature) => (
              <article key={feature.label} className="insights-page__feature">
                <strong>{feature.label}</strong>
                <span>{feature.detail}</span>
              </article>
            ))}
          </div>
        </header>

        <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5" aria-labelledby="private-report-title">
          <p className="insights-page__eyebrow">Personal report contents</p>
          <h2 id="private-report-title" className="text-lg font-extrabold tracking-tight text-slate-900">
            Sign in to view this saved report
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">
            No report lookup runs for visitors. Sign in to the account that created this report to view its saved questions, analytics, sharing controls, and expiry state. If it is no longer available, you can create a fresh report from the syllabus search.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link className="inline-flex rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-blue-700" to={signInPath}>
              Sign in to view report
            </Link>
            <Link className="inline-flex rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-bold text-blue-700 transition hover:bg-blue-50" to={ROUTES.syllabusSearch}>
              Start a new Predicted Questions search
            </Link>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="report-navigation-title">
          <p className="insights-page__eyebrow">Keep studying</p>
          <h2 id="report-navigation-title" className="text-lg font-extrabold tracking-tight text-slate-900">
            Explore public study views
          </h2>
          <nav className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-bold" aria-label="Related public study views">
            <Link className="insights-page__link" to={ROUTES.predicted}>Upcoming Paper Prediction</Link>
            <Link className="insights-page__link" to={ROUTES.predictionAnalysis}>Previous Paper Prediction</Link>
            <Link className="insights-page__link" to={ROUTES.compareQuestionPaper}>Compare question paper</Link>
            <Link className="insights-page__link" to={ROUTES.dashboard}>Choose another subject</Link>
          </nav>
        </section>
      </main>
    </PageShell>
  );
}

function SignedInInsightReportPage() {
  const { reportId } = useParams();
  const { user, profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const navigate = useNavigate();
  const reportContainerRef = useRef(null);
  const [deleteMySearchInsight, { isLoading: isDeleting }] = useDeleteMySearchInsightMutation();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showShareDialog, setShowShareDialog] = useState(false);
  const [isStoppingShare, setIsStoppingShare] = useState(false);
  const { showToast } = useToast();
  const { data: reportShareSettings } = useGetReportShareSettingsQuery();
  const [deleteError, setDeleteError] = useState("");
  const { currentData: report, isLoading, error, refetch } = useGetSearchInsightByIdQuery(
    { userId: user?.id, reportId },
    { skip: !user?.id || !reportId, refetchOnMountOrArgChange: true },
  );

  const insightSubject = useMemo(() => buildInsightSubject(report), [report]);
  const {
    pricing,
    isLoading: accessLoading,
  } = useSubjectAccess(report?.subjectId);

  // The RPC is authoritative.  Do not derive a saved-report lock from a
  // separately cached pricing/subscription query; that can briefly show an
  // account's stale full/preview state after a payment or account switch.
  const previewLocked = Boolean(report?.previewLocked);
  const showPaymentCta = Boolean(
      report?.previewLocked &&
      report?.paymentsEnabled === true &&
      report?.subscriptionRequired === true &&
      report?.access?.isAdmin !== true,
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

                  {showPaymentCta && insightSubject && !accessLoading && pricing && (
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

export default function InsightReportPage() {
  const { user } = useAuth();
  return user ? <SignedInInsightReportPage /> : <PublicInsightReportPage />;
}
