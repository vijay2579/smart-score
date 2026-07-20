import { useMemo } from "react";
import AppButton from "../core/AppButton";
import { SparkleIcon } from "../icons";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { AI_PREDICTED_QUESTIONS_LABEL } from "../../routes/paths";
import { buildTop40ShortlistSummary, PREDICTED_SHORTLIST_SIZE } from "../../utils/predictedExamPaper";
import { MUST_PREPARE_QUESTIONS_LABEL } from "../../utils/predictionAnalysis";

function LockIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function ConfidencePanel({ title, tone, children }) {
  return (
    <li className={`pred-confidence-note__tile pred-confidence-note__tile--${tone} dashboard-spotlight__panel`}>
      <h4 className="dashboard-spotlight__subheading pred-confidence-note__panel-title">{title}</h4>
      <div className="pred-confidence-note__panel-body">{children}</div>
    </li>
  );
}

function ProofStat({ tone, label, children }) {
  return (
    <div className={`dashboard-hub__stat dashboard-hub__stat--${tone} pred-confidence-note__proof-stat`}>
      <div className="dashboard-hub__stat-body">
        <span className="dashboard-hub__stat-value">{children}</span>
        <span className="dashboard-hub__stat-label">{label}</span>
      </div>
    </div>
  );
}

function ProofStats({ hitCount, hitMarks, totalMarks, hitRate }) {
  return (
    <div
      className="dashboard-hub__stats pred-confidence-note__proof-stats"
      aria-label="Shortlist results on latest paper"
    >
      <ProofStat tone="violet" label="Predicted">
        {PREDICTED_SHORTLIST_SIZE}
      </ProofStat>
      <ProofStat tone="blue" label="Appeared">
        {hitCount}
      </ProofStat>
      <ProofStat tone="indigo" label="Marks">
        {hitMarks}
        <span className="pred-confidence-note__stat-total">/{totalMarks}</span>
      </ProofStat>
      <ProofStat tone="amber" label="Paper">
        {hitRate}%
      </ProofStat>
    </div>
  );
}

export default function PredictionConfidenceNote({
  analysis,
  examLabel,
  onViewPaper,
  previewLocked = false,
  subject = null,
}) {
  const { openUpgradeModal } = useUpgradeModal();
  const summary = useMemo(() => buildTop40ShortlistSummary(analysis), [analysis]);
  const totalMarks = summary?.totalMarks ?? 0;

  if (!summary || !totalMarks || !summary.hasProof) return null;

  return (
    <aside className="pred-confidence-note" aria-label="How to read this report">
      <div className="pred-confidence-note__header">
        <span className="dashboard-hub__badge pred-confidence-note__badge">
          <SparkleIcon className="dashboard-hub__badge-icon" aria-hidden="true" />
          Shortlist proven on latest paper
        </span>
        {onViewPaper ? (
          <div className="pred-confidence-note__cta-wrap">
            <div className="pred-confidence-note__cta-row">
              {previewLocked && subject ? (
                <button
                  type="button"
                  className="pred-confidence-note__unlock-btn"
                  onClick={() => openUpgradeModal(subject)}
                  aria-label="Unlock subject to view full paper breakdown"
                >
                  <LockIcon className="pred-confidence-note__unlock-icon" />
                </button>
              ) : null}
              <AppButton
                variant="primary"
                size="sm"
                className={`pred-confidence-note__cta${previewLocked ? " pred-confidence-note__cta--locked" : ""}`}
                disabled={previewLocked}
                onClick={previewLocked ? undefined : onViewPaper}
              >
                View full paper
              </AppButton>
            </div>
          </div>
        ) : null}
      </div>

      <ol className="pred-confidence-note__grid">
        <ConfidencePanel title="Shortlist focus" tone="focus">
          <ul className="pred-confidence-note__bullets">
            <li>
              Study the <strong>{PREDICTED_SHORTLIST_SIZE} predicted questions</strong> — the same list on{" "}
              <strong>{AI_PREDICTED_QUESTIONS_LABEL}</strong>.
            </li>
            <li>
              On <strong>{examLabel}</strong>, <strong>{summary.hitCount} questions</strong> from this shortlist
              matched the paper (
              <strong>
                {summary.hitMarks}/{summary.totalMarks} marks, {summary.hitRate}%
              </strong>
              ). Use <strong>{MUST_PREPARE_QUESTIONS_LABEL}</strong> in View full paper to inspect each match.
            </li>
            {summary.allRepeatHitCount > summary.hitCount ? (
              <li>
                The full paper has <strong>{summary.allRepeatHitCount} repeat matches</strong> in total — the extra{" "}
                {summary.allRepeatHitCount - summary.hitCount} sit outside this shortlist.
              </li>
            ) : null}
          </ul>
        </ConfidencePanel>

        <ConfidencePanel title={`${examLabel} proof`} tone="proof">
          <ProofStats
            hitCount={summary.hitCount}
            hitMarks={summary.hitMarks}
            totalMarks={summary.totalMarks}
            hitRate={summary.hitRate}
          />
          <p className="dashboard-spotlight__muted pred-confidence-note__meta">
            Same numbers on {AI_PREDICTED_QUESTIONS_LABEL} and in the paper modal&apos;s{" "}
            <strong>{MUST_PREPARE_QUESTIONS_LABEL}</strong> filter.
          </p>
        </ConfidencePanel>
      </ol>
    </aside>
  );
}
