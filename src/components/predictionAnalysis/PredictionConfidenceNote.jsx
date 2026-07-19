import { useMemo } from "react";
import AppButton from "../core/AppButton";
import { SparkleIcon } from "../icons";
import { getLatestExamRepeatHits, computeStudyCoverageBands, resolveStudyDepthReport, buildPredictionViewPaperDisabledMessage } from "../../utils/predictionAnalysis";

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
    <div className="dashboard-hub__stats pred-confidence-note__proof-stats" aria-label="Top 20 repeat results on latest paper">
      <ProofStat tone="blue" label="Questions">
        {hitCount}
      </ProofStat>
      <ProofStat tone="indigo" label="Marks">
        {hitMarks}
        <span className="pred-confidence-note__stat-total">/{totalMarks}</span>
      </ProofStat>
      <ProofStat tone="violet" label="Paper">
        {hitRate}%
      </ProofStat>
    </div>
  );
}

export default function PredictionConfidenceNote({ analysis, examLabel, onViewPaper, previewLocked = false }) {
  const report = useMemo(() => resolveStudyDepthReport(analysis), [analysis]);
  const bands = useMemo(() => computeStudyCoverageBands(analysis), [analysis]);
  const top20Hits = useMemo(() => {
    const hits = getLatestExamRepeatHits(analysis);
    return hits.filter((row) => row.study_tier === 20);
  }, [analysis]);

  const tier20 = report.tiers.find((tier) => tier.study_question_count === 20);
  const tier30 = report.tiers.find((tier) => tier.study_question_count === 30);
  const totalMarks = report.total_marks ?? 0;

  const studyMarks = tier20?.covered_marks ?? bands[20].marks;
  const studyRate = tier20?.marks_rate ?? 0;
  const tier30Marks = tier30?.covered_marks ?? bands[30]?.marks ?? 0;
  const tier30Rate =
    tier30?.marks_rate ?? (totalMarks > 0 ? Math.round((tier30Marks / totalMarks) * 100) : 0);
  const hitMarks = top20Hits.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const hitCount = top20Hits.length;
  const hitRate = totalMarks > 0 && hitMarks > 0 ? Math.round((hitMarks / totalMarks) * 100) : 0;
  const stretchMarks = tier30Marks;
  const showStretch = stretchMarks > studyMarks && studyMarks > 0;
  const viewPaperDisabledReason = buildPredictionViewPaperDisabledMessage(previewLocked);

  if (!totalMarks || (!tier30Marks && !studyMarks && !hitMarks)) return null;

  return (
    <aside className="pred-confidence-note" aria-label="How to read this report">
      <div className="pred-confidence-note__header">
        <span className="dashboard-hub__badge pred-confidence-note__badge">
          <SparkleIcon className="dashboard-hub__badge-icon" aria-hidden="true" />
          Study smarter, not the whole syllabus
        </span>
        {onViewPaper ? (
          <div className="pred-confidence-note__cta-wrap">
            {previewLocked ? (
              <AppButton
                variant="primary"
                size="sm"
                className="pred-confidence-note__cta pred-confidence-note__cta--locked"
                disabled
                aria-describedby={viewPaperDisabledReason ? "pred-view-paper-disabled-reason" : undefined}
              >
                <LockIcon className="pred-confidence-note__cta-lock" />
                View full paper
              </AppButton>
            ) : (
              <AppButton
                variant="primary"
                size="sm"
                className="pred-confidence-note__cta"
                onClick={onViewPaper}
              >
                View full paper
              </AppButton>
            )}
            {viewPaperDisabledReason ? (
              <p id="pred-view-paper-disabled-reason" className="pred-confidence-note__cta-hint">
                {viewPaperDisabledReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <ol className="pred-confidence-note__grid">
        <ConfidencePanel title="Top 30 focus" tone="focus">
          <ul className="pred-confidence-note__bullets">
            <li>
              Study the <strong>top 30 most repeated</strong> questions for a strong score on {examLabel}.
            </li>
            {tier30Marks > 0 ? (
              <li>
                That focused list covers about <strong>{tier30Marks}/{totalMarks} marks</strong> ({tier30Rate}%)
                on the latest paper — without revising the whole syllabus.
              </li>
            ) : (
              <li>
                The same questions keep coming back — a <strong>short focused list</strong> beats the whole
                syllabus.
              </li>
            )}
          </ul>
        </ConfidencePanel>

        <ConfidencePanel
          title={hitMarks > 0 ? `${examLabel} proof` : "Top 20 coverage"}
          tone="proof"
        >
          {hitMarks > 0 ? (
            <>
              <ProofStats
                hitCount={hitCount}
                hitMarks={hitMarks}
                totalMarks={totalMarks}
                hitRate={hitRate}
              />
              {showStretch ? (
                <p className="dashboard-spotlight__muted pred-confidence-note__meta">
                  Top 30 stretch → ~<strong>{stretchMarks}m</strong> on the latest paper
                </p>
              ) : null}
            </>
          ) : (
            <p className="dashboard-spotlight__muted">
              ~<strong>{studyMarks}</strong>/{totalMarks} marks ({studyRate}%) from top 20.
            </p>
          )}
        </ConfidencePanel>
      </ol>
    </aside>
  );
}
