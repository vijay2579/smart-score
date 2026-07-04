import { useMemo, useState } from "react";
import {
  computeQuestionSetAnalytics,
  formatStudyMinutes,
  mergeAiQuestionPriorities,
  priorityTierMeta,
  resolveStudyPlans,
  scoreOutlookMeta,
  STUDY_PLAN_HORIZONS,
} from "../../utils/questionSetAnalytics";
import {
  buildQuestionLabelMap,
  replaceQuestionIdsInText,
} from "../../utils/questionContent";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

function StatPill({ value, label, tone = "blue" }) {
  return (
    <div className={`qs-report__stat qs-report__stat--${tone}`}>
      <span className="qs-report__stat-value">{value}</span>
      <span className="qs-report__stat-label">{label}</span>
    </div>
  );
}

function BreakdownBars({ title, items, labelKey = "label" }) {
  if (items.length === 0) return null;

  return (
    <section className="qs-report__panel" aria-label={title}>
      <h3 className="qs-report__panel-title">{title}</h3>
      <ul className="qs-report__bars">
        {items.map((item) => (
          <li key={`${title}-${item[labelKey] ?? item.marks ?? item.type}`} className="qs-report__bar-row">
            <div className="qs-report__bar-head">
              <span className="qs-report__bar-label">
                {item[labelKey] ?? (item.marks != null ? `${item.marks} marks` : item.type)}
              </span>
              <span className="qs-report__bar-meta">
                {item.count} · {item.share}%
              </span>
            </div>
            <div className="qs-report__bar-track" aria-hidden="true">
              <div className="qs-report__bar-fill" style={{ width: `${item.barWidth}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StudyPlansPanel({ studyPlans, questionLabels }) {
  const [activeKey, setActiveKey] = useState("oneDay");
  const activePlan = studyPlans[activeKey];

  if (!activePlan) return null;

  return (
    <section className="qs-report__panel qs-report__panel--wide" aria-label="Study schedule">
      <h3 className="qs-report__panel-title">Hour-by-hour study plans</h3>
      <div className="qs-report__plan-tabs" role="tablist" aria-label="Study plan length">
        {STUDY_PLAN_HORIZONS.map((horizon) => {
          const plan = studyPlans[horizon.key];
          const isActive = activeKey === horizon.key;
          return (
            <button
              key={horizon.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`qs-report__plan-tab${isActive ? " qs-report__plan-tab--active" : ""}${
                plan?.feasible ? " qs-report__plan-tab--feasible" : ""
              }`}
              onClick={() => setActiveKey(horizon.key)}
            >
              {horizon.label}
              {plan?.feasible && <span className="qs-report__plan-tab-badge">Fits</span>}
            </button>
          );
        })}
      </div>
      {activePlan.summary && <p className="qs-report__plan-summary">{activePlan.summary}</p>}
      <div className="qs-report__day-grid">
        {(activePlan.days ?? []).map((day) => (
          <article key={`${activeKey}-${day.label}`} className="qs-report__day-card">
            <header className="qs-report__day-head">
              <span className="qs-report__day-label">{day.label}</span>
              <strong className="qs-report__day-title">{day.title}</strong>
              <span className="qs-report__day-hours">{day.hours}</span>
            </header>
            <ul className="qs-report__day-blocks">
              {(day.blocks ?? []).map((block) => (
                <li key={`${day.label}-${block.time}-${block.focus}`} className="qs-report__day-block">
                  <span className="qs-report__day-time">{block.time}</span>
                  <span className="qs-report__day-focus">
                    {replaceQuestionIdsInText(block.focus, questionLabels)}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}

function PriorityQuestionList({ tier, items, questionLabels }) {
  const meta = priorityTierMeta(tier);
  if (items.length === 0) return null;

  return (
    <section className={`qs-report__priority-list qs-report__priority-list--${tier}`} aria-label={meta.label}>
      <header className="qs-report__priority-list-head">
        <h3 className="qs-report__priority-list-title">{meta.label}</h3>
        <span className={`qs-report__priority-list-count qs-report__priority-list-count--${meta.tone}`}>
          {items.length} Q · {formatStudyMinutes(items.reduce((s, q) => s + q.studyMinutes, 0))}
        </span>
      </header>
      <p className="qs-report__priority-list-hint">{meta.hint}</p>
      <ol className="qs-report__priority-questions">
        {items.map((item, index) => {
          const reason = replaceQuestionIdsInText(item.reason, questionLabels);
          return (
            <li key={item.id} className="qs-report__priority-q">
              <div className="qs-report__priority-q-head">
                <span className="qs-report__priority-q-rank">{index + 1}</span>
                <div className="qs-report__priority-q-badges">
                  {item.occurrence > 1 && (
                    <span className="qs-report__priority-q-badge qs-report__priority-q-badge--repeat">
                      {item.occurrence}× repeat
                    </span>
                  )}
                  <span className="qs-report__priority-q-badge">{item.marks} marks</span>
                  {item.typeLabel && (
                    <span className="qs-report__priority-q-badge qs-report__priority-q-badge--type">
                      {item.typeLabel}
                    </span>
                  )}
                  {item.difficulty && (
                    <span className="qs-report__priority-q-badge">{item.difficulty}</span>
                  )}
                  {item.isCompound && (
                    <span className="qs-report__priority-q-badge qs-report__priority-q-badge--compound">
                      Compound
                    </span>
                  )}
                  <span className="qs-report__priority-q-badge qs-report__priority-q-badge--time">
                    {formatStudyMinutes(item.studyMinutes)}
                  </span>
                </div>
              </div>
              <p className="qs-report__priority-q-topic">{item.topic}</p>
              <p className="qs-report__priority-q-preview">{item.preview || "Question text unavailable"}</p>
              {reason && <p className="qs-report__priority-q-reason">{reason}</p>}
              <a href={`#question-${item.id}`} className="qs-report__priority-q-jump">
                Jump to question ↓
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Reusable AI + stats report for any matched question set.
 * Pass `questions` for deterministic analytics; optional `aiReport` from syllabus-search.
 */
export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  extractedTopics = [],
  extractedKeywords = [],
  subjectLabel = "",
  className = "",
}) {
  const analytics = useMemo(() => computeQuestionSetAnalytics(questions), [questions]);
  const priorityTiers = useMemo(
    () => mergeAiQuestionPriorities(analytics.priorityTiers, aiReport?.questionPriorities),
    [analytics.priorityTiers, aiReport?.questionPriorities],
  );
  const outlook = scoreOutlookMeta(aiReport?.scoreOutlook);
  const { timeBudget } = priorityTiers;
  const examPrep = analytics.examPrep;
  const { coverageSimulator, topicTypeCrossTab, difficultyMarks, longTail, subPartRepeats } = examPrep;

  const studyPlans = useMemo(
    () => resolveStudyPlans(aiReport, timeBudget, priorityTiers),
    [aiReport, timeBudget, priorityTiers],
  );

  const questionLabels = useMemo(
    () => buildQuestionLabelMap(questions, priorityTiers.order),
    [questions, priorityTiers.order],
  );

  if (analytics.totalQuestions === 0) return null;

  const headline =
    aiReport?.headline ||
    `${analytics.totalQuestions} questions mapped${subjectLabel ? ` for ${subjectLabel}` : ""}`;

  const summary =
    aiReport?.summary ||
    "These questions cover your pasted syllabus. Start with high-priority repeats, then medium if you still have time.";

  const timeCrunchLine =
    aiReport?.timeCrunchSummary ||
    (timeBudget.feasibility?.oneDay
      ? `With 1 day: block ${formatStudyMinutes(timeBudget.recommendedFocusMinutes)} for must-do questions (${priorityTiers.high.length} high + core medium).`
      : timeBudget.feasibility?.twoDay
        ? `This set needs ~${timeBudget.totalHours}h — tight for 1 day but workable in 2 days. Start with all ${priorityTiers.high.length} high-priority questions.`
        : timeBudget.feasibility?.threeDay
          ? `Full coverage needs ~${timeBudget.totalHours}h — use the 3-day plan. Day 1: high tier only.`
          : `Heavy set (~${timeBudget.totalHours}h). Even 3 days is tight — focus on high tier (${formatStudyMinutes(timeBudget.highMinutes)}) and top repeats.`);

  return (
    <section
      className={`qs-report${className ? ` ${className}` : ""}`}
      aria-label="Question set analytics report"
    >
      <header className="qs-report__hero">
        <span className="qs-report__accent" aria-hidden="true" />
        <div className="qs-report__hero-top">
          <span className="qs-report__badge">
            <SparkleIcon className="qs-report__badge-icon" />
            AI analytics report
          </span>
          {aiReport?.scoreOutlook && (
            <span className={`qs-report__outlook qs-report__outlook--${outlook.tone}`}>
              {outlook.label}
            </span>
          )}
        </div>

        <h2 className="qs-report__headline">{headline}</h2>
        <p className="qs-report__summary">
          {replaceQuestionIdsInText(summary, questionLabels)}
        </p>

        <div className="qs-report__stats">
          <StatPill value={analytics.totalQuestions} label="Questions" tone="blue" />
          <StatPill value={analytics.totalMarks} label="Total marks" tone="indigo" />
          <StatPill value={`${analytics.repeatRate}%`} label="Repeats" tone="violet" />
          <StatPill value={analytics.uniqueTopics} label="Topics" tone="blue" />
        </div>

        {(extractedTopics.length > 0 || extractedKeywords.length > 0) && (
          <div className="qs-report__terms">
            {extractedTopics.length > 0 && (
              <p className="qs-report__terms-line">
                <strong>Topics matched:</strong> {extractedTopics.slice(0, 8).join(" · ")}
                {extractedTopics.length > 8 ? ` +${extractedTopics.length - 8} more` : ""}
              </p>
            )}
            {extractedKeywords.length > 0 && (
              <p className="qs-report__terms-line">
                <strong>Keywords matched:</strong> {extractedKeywords.slice(0, 8).join(" · ")}
                {extractedKeywords.length > 8 ? ` +${extractedKeywords.length - 8} more` : ""}
              </p>
            )}
          </div>
        )}
      </header>

      {coverageSimulator.totalQuestions > 0 && (
        <section
          className="qs-report__panel qs-report__panel--wide qs-report__coverage"
          aria-label="Cover the exam with less"
        >
          <h3 className="qs-report__panel-title">Cover the exam with less</h3>
          <p className="qs-report__coverage-lead">{coverageSimulator.headline}</p>
          <div className="qs-report__hour-budgets">
            {coverageSimulator.hourBudgets.map((budget) => (
              <article key={budget.hours} className="qs-report__hour-budget">
                <span className="qs-report__hour-budget-hours">{budget.hours}h study</span>
                <strong className="qs-report__hour-budget-pct">{budget.coveragePct}%</strong>
                <span className="qs-report__hour-budget-meta">
                  ~{budget.questionCount} questions · {budget.marksCovered}/{coverageSimulator.totalMarks} marks
                </span>
              </article>
            ))}
          </div>
          <ul className="qs-report__milestones">
            {coverageSimulator.milestones.slice(0, 5).map((point) => (
              <li key={point.questionCount} className="qs-report__milestone">
                <span className="qs-report__milestone-count">Top {point.questionCount}</span>
                <div className="qs-report__bar-track" aria-hidden="true">
                  <div
                    className="qs-report__bar-fill qs-report__bar-fill--coverage"
                    style={{ width: `${point.coveragePct}%` }}
                  />
                </div>
                <span className="qs-report__milestone-pct">{point.coveragePct}% marks</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="qs-report__panel qs-report__panel--wide qs-report__time-crunch" aria-label="Time crunch">
        <h3 className="qs-report__panel-title">Time crunch — 1, 2, or 3 days</h3>
        <p className="qs-report__time-crunch-lead">
          {replaceQuestionIdsInText(timeCrunchLine, questionLabels)}
        </p>
        <div className="qs-report__horizon-feasibility">
          {STUDY_PLAN_HORIZONS.map((horizon) => {
            const fits = timeBudget.feasibility?.[horizon.key];
            return (
              <span
                key={horizon.key}
                className={`qs-report__horizon-chip${fits ? " qs-report__horizon-chip--fits" : ""}`}
              >
                {horizon.label}
                {fits ? " — fits" : " — tight"}
              </span>
            );
          })}
        </div>
        <div className="qs-report__time-grid">
          <div className="qs-report__time-block qs-report__time-block--high">
            <span className="qs-report__time-block-label">High priority</span>
            <strong>{formatStudyMinutes(timeBudget.highMinutes)}</strong>
            <span>{priorityTiers.high.length} questions</span>
          </div>
          <div className="qs-report__time-block qs-report__time-block--medium">
            <span className="qs-report__time-block-label">Medium</span>
            <strong>{formatStudyMinutes(timeBudget.mediumMinutes)}</strong>
            <span>{priorityTiers.medium.length} questions</span>
          </div>
          <div className="qs-report__time-block qs-report__time-block--low">
            <span className="qs-report__time-block-label">Low / skim</span>
            <strong>{formatStudyMinutes(timeBudget.lowMinutes)}</strong>
            <span>{priorityTiers.low.length} questions</span>
          </div>
        </div>
      </section>

      <div className="qs-report__priority-columns">
        <PriorityQuestionList tier="high" items={priorityTiers.high} questionLabels={questionLabels} />
        <PriorityQuestionList tier="medium" items={priorityTiers.medium} questionLabels={questionLabels} />
        <PriorityQuestionList tier="low" items={priorityTiers.low} questionLabels={questionLabels} />
      </div>

      {subPartRepeats.clusters.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide qs-report__subparts" aria-label="Sub-part repeat analysis">
          <h3 className="qs-report__panel-title">Hidden repeats inside compound questions</h3>
          <p className="qs-report__subparts-lead">
            Whole questions may look different, but individual sub-asks often repeat — only visible because
            we structured sub-parts from your papers ({subPartRepeats.structuredQuestionCount} compound questions analysed).
          </p>
          <div className="qs-report__subpart-grid">
            {subPartRepeats.clusters.map((cluster) => (
              <article key={cluster.id} className="qs-report__subpart-card">
                <p className="qs-report__subpart-headline">{cluster.headline}</p>
                <p className="qs-report__subpart-preview">{cluster.preview}</p>
                <ul className="qs-report__subpart-parents">
                  {cluster.parentQuestions.slice(0, 4).map((parent) => (
                    <li key={parent.id}>
                      <span className="qs-report__subpart-topic">{parent.topic}</span>
                      <span className="qs-report__subpart-parent-preview">{parent.preview}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
      )}

      {topicTypeCrossTab.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Topic by question type">
          <h3 className="qs-report__panel-title">How to study each topic</h3>
          <p className="qs-report__cross-lead">
            Topic weight alone isn&apos;t enough — this cross-tab tells you whether to read, derive, or drill problems.
          </p>
          <div className="qs-report__cross-grid">
            {topicTypeCrossTab.slice(0, 6).map((topic) => (
              <article key={topic.name} className="qs-report__cross-card">
                <header className="qs-report__cross-head">
                  <strong>{topic.name}</strong>
                  <span>{topic.dominantShare}% {topic.dominantType}</span>
                </header>
                <ul className="qs-report__cross-types">
                  {topic.types.slice(0, 3).map((row) => (
                    <li key={`${topic.name}-${row.type}`}>
                      {row.label} · {row.count} ({row.share}%)
                    </li>
                  ))}
                </ul>
                <p className="qs-report__cross-hint">{topic.studyHint}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {difficultyMarks.rows.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Difficulty versus marks">
          <h3 className="qs-report__panel-title">Difficulty vs marks — where time pays off</h3>
          <p className="qs-report__diff-lead">{difficultyMarks.insight}</p>
          <ul className="qs-report__bars">
            {difficultyMarks.rows.map((row) => (
              <li key={row.difficulty} className="qs-report__bar-row">
                <div className="qs-report__bar-head">
                  <span className="qs-report__bar-label">{row.label}</span>
                  <span className="qs-report__bar-meta">
                    avg {row.avgMarks}m · {row.count} Q · {row.marksShare}% of marks
                  </span>
                </div>
                <div className="qs-report__bar-track" aria-hidden="true">
                  <div className="qs-report__bar-fill qs-report__bar-fill--difficulty" style={{ width: `${row.barWidth}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <StudyPlansPanel studyPlans={studyPlans} questionLabels={questionLabels} />

      <div className="qs-report__grid">
        <BreakdownBars title="Marks breakdown" items={analytics.marksBreakdown} labelKey="label" />
        <BreakdownBars title="Question types" items={analytics.typeBreakdown} labelKey="label" />
      </div>

      {analytics.topicBreakdown.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Topic weight">
          <h3 className="qs-report__panel-title">Topic weight — where marks sit</h3>
          <ul className="qs-report__topics">
            {analytics.topicBreakdown.slice(0, 6).map((topic) => (
              <li key={topic.name} className="qs-report__topic">
                <div className="qs-report__topic-head">
                  <span className="qs-report__topic-name">{topic.name}</span>
                  <span className="qs-report__topic-meta">
                    {topic.totalMarks} marks · {topic.count} Q · {topic.repeatCount} repeats
                  </span>
                </div>
                <div className="qs-report__bar-track" aria-hidden="true">
                  <div className="qs-report__bar-fill qs-report__bar-fill--topic" style={{ width: `${topic.barWidth}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {aiReport?.priorityTopics?.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Priority topics">
          <h3 className="qs-report__panel-title">Revise these topics first</h3>
          <div className="qs-report__priority-grid">
            {aiReport.priorityTopics.map((item) => (
              <article key={item.topic} className="qs-report__priority-card">
                <p className="qs-report__priority-topic">{item.topic}</p>
                <p className="qs-report__priority-reason">{item.reason}</p>
                <p className="qs-report__priority-focus">{item.focus}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {aiReport?.quickWins?.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Quick wins">
          <h3 className="qs-report__panel-title">Quick wins — fast marks</h3>
          <ul className="qs-report__bullets">
            {aiReport.quickWins.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </section>
      )}

      {aiReport?.studyPlan?.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide" aria-label="Study plan">
          <h3 className="qs-report__panel-title">Your study plan</h3>
          <ol className="qs-report__plan">
            {aiReport.studyPlan.map((step) => (
              <li key={step.step} className="qs-report__plan-step">
                <span className="qs-report__plan-num">{step.step}</span>
                <span className="qs-report__plan-action">{step.action}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="qs-report__grid qs-report__grid--tips">
        {aiReport?.examDayStrategy && (
          <section className="qs-report__panel" aria-label="Exam day strategy">
            <h3 className="qs-report__panel-title">Exam day strategy</h3>
            <p className="qs-report__strategy">{aiReport.examDayStrategy}</p>
          </section>
        )}

        {aiReport?.examTips?.length > 0 && (
          <section className="qs-report__panel" aria-label="Exam tips">
            <h3 className="qs-report__panel-title">Exam tips</h3>
            <ul className="qs-report__bullets">
              {aiReport.examTips.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        )}

        {(aiReport?.gaps?.length > 0 || analytics.topRepeats.length > 0) && (
          <section className="qs-report__panel" aria-label="Risks and repeats">
            <h3 className="qs-report__panel-title">
              {aiReport?.gaps?.length > 0 ? "Watch out for" : "Top repeats"}
            </h3>
            {aiReport?.gaps?.length > 0 && (
              <ul className="qs-report__bullets qs-report__bullets--warn">
                {aiReport.gaps.map((gap) => (
                  <li key={gap}>{gap}</li>
                ))}
              </ul>
            )}
            {analytics.topRepeats.length > 0 && (
              <ul className="qs-report__repeats">
                {analytics.topRepeats.map((item) => (
                  <li key={item.id} className="qs-report__repeat">
                    <span className="qs-report__repeat-badge">
                      {item.occurrence}× · {item.marks}m
                    </span>
                    <span className="qs-report__repeat-topic">{item.topic}</span>
                    <span className="qs-report__repeat-preview">{item.preview}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {longTail.length > 0 && (
        <section className="qs-report__panel qs-report__panel--wide qs-report__longtail" aria-label="Extra time list">
          <h3 className="qs-report__panel-title">If you have extra time</h3>
          <p className="qs-report__longtail-lead">
            Lower priority — appeared once in our bank. Tackle these only after high and medium sets are done (
            {longTail.length} shown of{" "}
            {questions.filter((q) => (Number(q.occurrence_count) || 0) <= 1).length} single-appearance questions).
          </p>
          <ul className="qs-report__longtail-list">
            {longTail.map((item) => (
              <li key={item.id} className="qs-report__longtail-item">
                <span className="qs-report__longtail-badge">
                  1× · {item.marks}m{item.difficulty ? ` · ${item.difficulty}` : ""}
                </span>
                <span className="qs-report__longtail-topic">{item.topic}</span>
                <span className="qs-report__longtail-preview">{item.preview}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
