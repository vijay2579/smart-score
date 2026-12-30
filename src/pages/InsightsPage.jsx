import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SparkleIcon } from "../components/icons";
import ConfirmDialog from "../components/core/ConfirmDialog";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import AppButton from "../components/core/AppButton";
import { useAuth } from "../context/AuthContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useUpgradeModal } from "../context/UpgradeModalContext";
import { INSIGHTS_TITLE, ROUTES, UNIT_SEARCH_LABEL } from "../routes/paths";
import { useDeleteMySearchInsightMutation, useGetMySearchInsightsQuery } from "../store/contentApi";
import { scoreOutlookMeta } from "../utils/questionSetAnalytics";
import { daysUntil, formatDate } from "../utils/date";
import { BANNER_ERROR, EMPTY_STATE } from "../styles/ui";
import "../styles/component/InsightsPage.scss";

const REPORT_FEATURES = [
  { label: "Must-do list", detail: "High / medium / low priority questions" },
  { label: "Coverage map", detail: "How much exam you cover with less study" },
  { label: "Breakdown", detail: "Marks, types, and topics in your set" },
];

function HeroStat({ value, label, tone = "blue" }) {
  return (
    <div className={`insights-page__stat insights-page__stat--${tone}`}>
      <span className="insights-page__stat-value">{value}</span>
      <span className="insights-page__stat-label">{label}</span>
    </div>
  );
}

function buildInsightsOverview(reports) {
  if (!reports.length) return null;

  const totalQuestions = reports.reduce((sum, report) => sum + report.questionCount, 0);
  const subjects = new Set(reports.map((report) => report.subjectName));
  const outlookCounts = { strong: 0, moderate: 0, "needs-work": 0 };

  for (const report of reports) {
    if (report.scoreOutlook && outlookCounts[report.scoreOutlook] != null) {
      outlookCounts[report.scoreOutlook] += 1;
    }
  }

  const soonestExpiry = reports.reduce((earliest, report) => {
    if (report.keptWhileShared || !report.expiresAt) return earliest;
    if (!earliest) return report.expiresAt;
    return new Date(report.expiresAt) < new Date(earliest) ? report.expiresAt : earliest;
  }, null);

  const daysToSoonest = daysUntil(soonestExpiry);
  const highPriorityTotal = reports.reduce(
    (sum, report) => sum + (report.highPriorityCount || 0),
    0,
  );

  return {
    reportCount: reports.length,
    totalQuestions,
    subjectCount: subjects.size,
    daysToSoonest,
    soonestExpiry,
    outlookCounts,
    highPriorityTotal,
  };
}

function InsightsHero({ overview, paymentsEnabled = true }) {
  if (!overview) {
    return (
      <header className="insights-page__hero">
        <span className="insights-page__accent" aria-hidden="true" />
        <div>
          <p className="insights-page__eyebrow">AI study reports</p>
          <h1 className="insights-page__title">{INSIGHTS_TITLE}</h1>
          <p className="insights-page__lead">
            Run a search on{" "}
            <Link to={ROUTES.syllabusSearch} className="insights-page__link">
              {UNIT_SEARCH_LABEL}
            </Link>{" "}
            — internals, unit tests, or finals — and your full analytics report is saved here for 30 days, or longer while shared.
          </p>
        </div>

        <div className="insights-page__features" aria-label="What each report includes">
          {REPORT_FEATURES.map((feature) => (
            <article key={feature.label} className="insights-page__feature">
              <strong>{feature.label}</strong>
              <span>{feature.detail}</span>
            </article>
          ))}
        </div>
      </header>
    );
  }

  const expiryLabel =
    overview.daysToSoonest == null
      ? "Kept while shared"
      : overview.daysToSoonest === 0
        ? "Next expires today"
        : `Next expires in ${overview.daysToSoonest}d`;

  return (
    <header className="insights-page__hero">
      <span className="insights-page__accent" aria-hidden="true" />
      <div>
        <p className="insights-page__eyebrow">
          {overview.reportCount} active report{overview.reportCount === 1 ? "" : "s"} · unshared reports expire after 30 days
        </p>
        <h1 className="insights-page__title">{INSIGHTS_TITLE}</h1>
        <p className="insights-page__lead">
          Re-open any search to see priority questions, coverage, and breakdown.
          {overview.highPriorityTotal > 0 && !paymentsEnabled && (
            <>
              {" "}
              You have <strong>{overview.highPriorityTotal} must-do questions</strong> flagged across
              active reports.
            </>
          )}
        </p>
      </div>

      <div className="insights-page__stats">
        <HeroStat value={overview.reportCount} label="Saved" tone="blue" />
        <HeroStat value={overview.totalQuestions} label="Questions mapped" tone="indigo" />
        <HeroStat value={overview.subjectCount} label="Subjects" tone="violet" />
        <HeroStat
          value={overview.daysToSoonest ?? "—"}
          label={expiryLabel}
          tone={overview.daysToSoonest != null && overview.daysToSoonest <= 2 ? "amber" : "blue"}
        />
      </div>

      {(overview.outlookCounts.strong > 0 ||
        overview.outlookCounts.moderate > 0 ||
        overview.outlookCounts["needs-work"] > 0) &&
        !paymentsEnabled && (
        <div className="insights-page__outlook-row" aria-label="Prep outlook across reports">
          {overview.outlookCounts.strong > 0 && (
            <span className="insights-page__outlook-chip insights-page__outlook-chip--green">
              {overview.outlookCounts.strong} strong prep
            </span>
          )}
          {overview.outlookCounts.moderate > 0 && (
            <span className="insights-page__outlook-chip insights-page__outlook-chip--blue">
              {overview.outlookCounts.moderate} moderate
            </span>
          )}
          {overview.outlookCounts["needs-work"] > 0 && (
            <span className="insights-page__outlook-chip insights-page__outlook-chip--amber">
              {overview.outlookCounts["needs-work"]} need focus
            </span>
          )}
        </div>
      )}

      <p className="insights-page__renew-hint">
        Run a new search on{" "}
        <Link to={ROUTES.syllabusSearch} className="insights-page__link">
          {UNIT_SEARCH_LABEL}
        </Link>{" "}
        anytime
        {overview.soonestExpiry
          ? ` · oldest slot clears ${formatDate(overview.soonestExpiry)}`
          : ""}
      </p>
    </header>
  );
}

function PublicInsightsPage() {
  return (
    <PageShell>
      <main data-testid="public-insights-page" className="insights-page">
        <InsightsHero overview={null} />

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="public-insights-explore-title">
          <p className="insights-page__eyebrow">Browse the study tools</p>
          <h2 id="public-insights-explore-title" className="text-lg font-extrabold tracking-tight text-slate-900">
            Explore useful AI insights without an account
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Start with public study views for your selected VTU subject. Sign-in is only needed when a tool saves personal reports, uses an upload, or performs a paid account action.
          </p>
          <nav className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Public AI insight views">
            <Link className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-3 text-sm font-bold text-blue-800 transition hover:border-blue-200 hover:bg-blue-100" to={ROUTES.predicted}>
              Upcoming Paper Prediction
              <span className="mt-1 block text-xs font-medium text-blue-700">Review the public predicted-question view.</span>
            </Link>
            <Link className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-3 text-sm font-bold text-blue-800 transition hover:border-blue-200 hover:bg-blue-100" to={ROUTES.predictionAnalysis}>
              Previous Paper Prediction
              <span className="mt-1 block text-xs font-medium text-blue-700">Compare past-paper patterns and prediction context.</span>
            </Link>
            <Link className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-800 transition hover:border-slate-300 hover:bg-slate-100" to={ROUTES.mostAppeared}>
              Most-appeared questions
              <span className="mt-1 block text-xs font-medium text-slate-600">Browse ranked questions from the selected subject.</span>
            </Link>
            <Link className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold text-slate-800 transition hover:border-slate-300 hover:bg-slate-100" to={ROUTES.compareQuestionPaper}>
              Compare question paper
              <span className="mt-1 block text-xs font-medium text-slate-600">Read how the protected upload workflow works.</span>
            </Link>
          </nav>
        </section>

        <section className="rounded-2xl border border-violet-100 bg-violet-50/60 p-4 sm:p-5" aria-labelledby="public-insights-private-title">
          <p className="insights-page__eyebrow">Your account stays private</p>
          <h2 id="public-insights-private-title" className="text-lg font-extrabold tracking-tight text-slate-900">
            Saved report history is personal
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-700">
            This page does not load or invent reports for visitors. After you generate a Predicted Questions report, sign in to revisit its questions, coverage, breakdown, sharing controls, and retention details.
          </p>
          <Link className="mt-4 inline-flex rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-blue-700" to={ROUTES.syllabusSearch}>
            Open Predicted Questions
          </Link>
        </section>
      </main>
    </PageShell>
  );
}

function InsightCardUnlockButton({ report }) {
  const { openUpgradeModal } = useUpgradeModal();

  function handleClick(event) {
    event.preventDefault();
    event.stopPropagation();
    openUpgradeModal({
      id: report.subjectId,
      full_name: report.subjectName,
      canonical_name: report.subjectName,
    });
  }

  return (
    <AppButton type="button" variant="primary" size="xs" onClick={handleClick}>
      Unlock subject
    </AppButton>
  );
}

function InsightCard({ report, onRemove }) {
  // The list RPC evaluates ownership, pricing, policy, subscription and
  // admin state server-side.  Never recompute this from separately cached
  // client queries, which can flash another account's access after a switch.
  const previewLocked = Boolean(report.previewLocked);
  const showPaymentCta = Boolean(
    report.previewLocked &&
      report.paymentsEnabled === true &&
      report.access?.subscriptionRequired === true,
  );
  const outlook = scoreOutlookMeta(report.scoreOutlook);
  const daysLeft = report.keptWhileShared ? null : daysUntil(report.expiresAt);
  const expiryPct =
    daysLeft == null ? null : Math.max(Math.min(Math.round((daysLeft / 30) * 100), 100), 4);

  return (
    <article className={`insights-card${previewLocked ? " insights-card--locked" : ""}`}>
      <Link to={`${ROUTES.insights}/${report.id}`} className="insights-card__open">
        <div className="insights-card__top">
          <span className="insights-card__badge">
            <SparkleIcon className="insights-card__badge-icon" />
            AI report
          </span>
          {previewLocked ? (
            <span className="insights-card__lock-chip">Unlock subject to view</span>
          ) : (
            report.scoreOutlook && (
              <span className={`insights-card__outlook insights-card__outlook--${outlook.tone}`}>
                {outlook.label}
              </span>
            )
          )}
        </div>

        <h2 className="insights-card__title">
          {report.headline || `${report.questionCount} questions · ${report.subjectName}`}
        </h2>

        {previewLocked ? (
          <p className="insights-card__summary insights-card__summary--locked">
            Full priority list and breakdown are locked for this subject. Open the
            report to preview coverage, or unlock for everything.
          </p>
        ) : (
          report.summary && <p className="insights-card__summary">{report.summary}</p>
        )}

        {!previewLocked && (report.priorityTopicLabels?.length > 0 || report.highPriorityCount > 0) && (
          <div className="insights-card__highlights">
            {report.highPriorityCount > 0 && (
              <span className="insights-card__chip insights-card__chip--high">
                {report.highPriorityCount} must-do
              </span>
            )}
            {report.extractedTopics?.length > 0 && (
              <span className="insights-card__chip">
                {report.extractedTopics.length} syllabus topic
                {report.extractedTopics.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
        )}

        {!previewLocked && report.priorityTopicLabels?.length > 0 && (
          <ul className="insights-card__topics" aria-label="Revise first">
            {report.priorityTopicLabels.map((topic) => (
              <li key={topic}>{topic}</li>
            ))}
          </ul>
        )}

        <div className="insights-card__meta">
          <span>{report.subjectName}</span>
          <span>{report.questionCount} question{report.questionCount === 1 ? "" : "s"}</span>
          <span>{formatDate(report.createdAt)}</span>
        </div>

        {daysLeft != null && expiryPct != null && (
          <div className="insights-card__expiry-bar" aria-hidden="true">
            <div className="insights-card__expiry-fill" style={{ width: `${expiryPct}%` }} />
          </div>
        )}

        {report.keptWhileShared && <p className="insights-card__expiry">No expiry while shared · stop sharing or remove the report anytime</p>}
        {daysLeft != null && (
          <p className="insights-card__expiry">
            {daysLeft === 0
              ? "Expires today — open now or run a fresh search"
              : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left · until ${formatDate(report.expiresAt)}`}
          </p>
        )}
      </Link>

      <div className="insights-card__actions">
        {showPaymentCta && <InsightCardUnlockButton report={report} />}
        <button type="button" onClick={() => onRemove(report)} aria-label={`Remove ${report.subjectName} report`}>
          Remove report
        </button>
      </div>
    </article>
  );
}

function SignedInInsightsPage() {
  const { user } = useAuth();
  const { paymentsEnabled } = usePaywallSettings();
  const { currentData: currentReports, isLoading, error } = useGetMySearchInsightsQuery(user?.id, {
    skip: !user?.id,
    refetchOnMountOrArgChange: true,
  });
  const reports = useMemo(() => currentReports ?? [], [currentReports]);
  const [deleteMySearchInsight, { isLoading: isDeleting }] = useDeleteMySearchInsightMutation();
  const [reportToDelete, setReportToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState("");

  const overview = useMemo(() => buildInsightsOverview(reports), [reports]);
  const errorMessage = error?.message || (error ? "Couldn't load your reports." : null);

  async function handleDeleteReport() {
    if (!reportToDelete) return;
    try {
      await deleteMySearchInsight({ reportId: reportToDelete.id }).unwrap();
      setReportToDelete(null);
      setDeleteError("");
    } catch (deleteRequestError) {
      setDeleteError(deleteRequestError?.data?.message || deleteRequestError?.message || "Could not remove this report. Please try again.");
      setReportToDelete(null);
    }
  }

  return (
    <PageShell>
      <div className="insights-page">
        {!isLoading && <InsightsHero overview={overview} paymentsEnabled={paymentsEnabled} />}
        {!isLoading && (
          <Link
            to={ROUTES.compareQuestionPaper}
            className="inline-flex w-fit items-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-700 transition hover:bg-blue-100"
          >
            Compare an uploaded question paper
          </Link>
        )}

        {isLoading && (
          <header className="insights-page__hero insights-page__hero--loading">
            <span className="insights-page__accent" aria-hidden="true" />
            <div>
              <p className="insights-page__eyebrow">AI study reports</p>
              <h1 className="insights-page__title">{INSIGHTS_TITLE}</h1>
            </div>
          </header>
        )}

        {isLoading && (
          <div className="insights-page__loader">
            <Loader label="Loading your reports…" size="md" />
          </div>
        )}

        {errorMessage && <p className={BANNER_ERROR}>{errorMessage}</p>}
        {deleteError && <p className={BANNER_ERROR} role="alert">{deleteError}</p>}

        {!isLoading && !errorMessage && reports.length === 0 && (
          <div className={`${EMPTY_STATE} insights-page__empty`}>
            <p>No reports yet.</p>
            <p className="insights-page__empty-hint">
              Run a search on{" "}
              <Link to={ROUTES.syllabusSearch} className="insights-page__link">
                {UNIT_SEARCH_LABEL}
              </Link>{" "}
              — your priority list, coverage, and breakdown will appear here for 30 days, or longer while shared.
            </p>
          </div>
        )}

        {!isLoading && reports.length > 0 && (
          <div className="insights-page__grid">
            {reports.map((report) => (
              <InsightCard key={report.id} report={report} onRemove={setReportToDelete} />
            ))}
          </div>
        )}
        {reportToDelete && (
          <ConfirmDialog
            title="Remove this predicted questions report?"
            message={`This permanently removes the saved report for ${reportToDelete.subjectName}.`}
            confirmLabel="Remove report"
            danger
            loading={isDeleting}
            onCancel={() => setReportToDelete(null)}
            onConfirm={handleDeleteReport}
          />
        )}
      </div>
    </PageShell>
  );
}

export default function InsightsPage() {
  const { user } = useAuth();
  return user ? <SignedInInsightsPage /> : <PublicInsightsPage />;
}
