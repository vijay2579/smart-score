import { useEffect, useMemo, useState } from "react";
import ReportMatchedQuestions from "./ReportMatchedQuestions";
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
import { buildReportGuidePanels } from "../../utils/reportGuideBullets";
import "../../styles/component/QuestionSetAnalyticsReport.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

function StatPill({ value, label }) {
  return (
    <div className="qs-report__stat">
      <span className="qs-report__stat-value">{value}</span>
      <span className="qs-report__stat-label">{label}</span>
    </div>
  );
}

function ReportTabShell({
  idPrefix,
  ariaLabel,
  tabs,
  activeKey,
  onTabChange,
  children,
  panelClassName = "",
}) {
  const activeTab = tabs.find((tab) => tab.key === activeKey) ?? tabs[0];
  if (!activeTab) return null;

  return (
    <div className="qs-report__tab-shell">
      <div className="qs-report__tab-bar" role="tablist" aria-label={ariaLabel}>
        {tabs.map((tab) => {
          const isActive = activeKey === tab.key;
          const toneClass = tab.tone ? ` qs-report__tab--${tab.tone}` : "";
          return (
            <button
              key={tab.key}
              id={`${idPrefix}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${idPrefix}-panel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              className={`qs-report__tab${isActive ? " qs-report__tab--active" : ""}${toneClass}`}
              onClick={() => onTabChange(tab.key)}
            >
              <span className="qs-report__tab-label">{tab.label}</span>
              {tab.badge ? <span className="qs-report__tab-badge">{tab.badge}</span> : null}
            </button>
          );
        })}
      </div>
      <div
        id={`${idPrefix}-panel-${activeKey}`}
        className={`qs-report__tab-panel${activeTab.tone ? ` qs-report__tab-panel--${activeTab.tone}` : ""}${
          panelClassName ? ` ${panelClassName}` : ""
        }`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-${activeKey}`}
      >
        {children(activeTab)}
      </div>
    </div>
  );
}

function GuideTabsPanel({ panels, sectionId }) {
  const [activeKey, setActiveKey] = useState(panels[0]?.key ?? "");

  useEffect(() => {
    if (!panels.some((panel) => panel.key === activeKey)) {
      setActiveKey(panels[0]?.key ?? "");
    }
  }, [panels, activeKey]);

  if (panels.length === 0) return null;

  const tabs = panels.map((panel) => ({
    key: panel.key,
    label: panel.title,
    tone: panel.tone,
  }));

  return (
    <section
      id={sectionId}
      className="qs-report__section qs-report__section--wide"
      aria-label="Study guidance"
    >
      <h3 className="qs-report__section-title">Study guidance</h3>
      <ReportTabShell
        idPrefix="qs-guide"
        ariaLabel="Study guidance topics"
        tabs={tabs}
        activeKey={activeKey}
        onTabChange={setActiveKey}
      >
        {(activeTab) => {
          const panel = panels.find((item) => item.key === activeTab.key);
          if (!panel) return null;
          return (
            <ul className="qs-report__guide-list">
              {panel.items.map((item, index) => (
                <li key={`${panel.key}-${index}`}>{item}</li>
              ))}
            </ul>
          );
        }}
      </ReportTabShell>
    </section>
  );
}

function CoveragePanel({ coverageSimulator, sectionId, className = "" }) {
  if (coverageSimulator.totalQuestions <= 0) return null;

  return (
    <section
      id={sectionId}
      className={`qs-report__section qs-report__section--wide qs-report__section--coverage${className ? ` ${className}` : ""}`}
      aria-label="Coverage"
    >
      <h3 className="qs-report__section-title">Cover the exam with less</h3>
      <p className="qs-report__section-lead">{coverageSimulator.headline}</p>
      <div className="qs-report__hour-budgets">
        {coverageSimulator.hourBudgets.map((budget) => (
          <article key={budget.hours} className="qs-report__hour-budget">
            <span>{budget.hours}h study</span>
            <strong>{budget.coveragePct}%</strong>
            <em>
              ~{budget.questionCount} Q · {budget.marksCovered}/{coverageSimulator.totalMarks} marks
            </em>
          </article>
        ))}
      </div>
    </section>
  );
}

function MiniBars({ title, items, labelKey = "label" }) {
  if (!items.length) return null;

  return (
    <div className="qs-report__mini-bars" aria-label={title}>
      <h3 className="qs-report__mini-title">{title}</h3>
      <ul className="qs-report__bars">
        {items.slice(0, 5).map((item) => (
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
    </div>
  );
}

function TopicWeightMini({ topics }) {
  if (!topics.length) return null;

  return (
    <div className="qs-report__mini-bars" aria-label="Topic weight">
      <h3 className="qs-report__mini-title">Topic weight — where marks sit</h3>
      <ul className="qs-report__bars">
        {topics.slice(0, 5).map((topic) => (
          <li key={topic.name} className="qs-report__bar-row">
            <div className="qs-report__bar-head">
              <span className="qs-report__bar-label">{topic.name}</span>
              <span className="qs-report__bar-meta">
                {topic.totalMarks}m · {topic.count} Q
              </span>
            </div>
            <div className="qs-report__bar-track" aria-hidden="true">
              <div className="qs-report__bar-fill qs-report__bar-fill--topic" style={{ width: `${topic.barWidth}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StudyPlansPanel({ studyPlans, questionLabels, sectionId }) {
  const [activeKey, setActiveKey] = useState("oneDay");
  const activePlan = studyPlans[activeKey];

  if (!activePlan) return null;

  const tabs = STUDY_PLAN_HORIZONS.map((horizon) => ({
    key: horizon.key,
    label: horizon.label,
    tone: "plan",
    badge: studyPlans[horizon.key]?.feasible ? "Fits" : null,
  }));

  return (
    <section
      id={sectionId}
      className="qs-report__section qs-report__section--wide"
      aria-label="Study schedule"
    >
      <h3 className="qs-report__section-title">Hour-by-hour study plans</h3>
      <ReportTabShell
        idPrefix="qs-plan"
        ariaLabel="Study plan length"
        tabs={tabs}
        activeKey={activeKey}
        onTabChange={setActiveKey}
      >
        {() => (
          <>
            {activePlan.summary && (
              <p className="qs-report__plan-summary">{activePlan.summary}</p>
            )}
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
          </>
        )}
      </ReportTabShell>
    </section>
  );
}

function PriorityQuestionList({ tier, items, questionLabels }) {
  const meta = priorityTierMeta(tier);
  if (items.length === 0) return null;

  return (
    <section
      className={`qs-report__priority qs-report__priority--${tier}`}
      aria-label={meta.label}
    >
      <header className="qs-report__priority-head">
        <h3 className="qs-report__priority-title">{meta.label}</h3>
        <span className="qs-report__priority-count">
          {items.length} Q · {formatStudyMinutes(items.reduce((s, q) => s + q.studyMinutes, 0))}
        </span>
      </header>
      <p className="qs-report__priority-hint">{meta.hint}</p>
      <div className="qs-report__priority-scroll">
        <ol className="qs-report__priority-questions">
          {items.map((item, index) => {
            const reason = replaceQuestionIdsInText(item.reason, questionLabels);
            return (
              <li key={item.id} className="qs-report__priority-q">
                <div className="qs-report__priority-q-top">
                  <span className="qs-report__priority-q-rank">{index + 1}</span>
                  <span className="qs-report__priority-q-marks">{item.marks}m</span>
                  {item.occurrence > 1 && (
                    <span className="qs-report__priority-q-tag">{item.occurrence}×</span>
                  )}
                </div>
                <p className="qs-report__priority-q-topic">{item.topic}</p>
                <p className="qs-report__priority-q-preview">
                  {item.preview || "Question text unavailable"}
                </p>
                {reason && <p className="qs-report__priority-q-reason">{reason}</p>}
                <a href={`#question-${item.id}`} className="qs-report__priority-q-link">
                  View question ↓
                </a>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

export default function QuestionSetAnalyticsReport({
  questions = [],
  aiReport = null,
  extractedTopics = [],
  extractedKeywords = [],
  subjectLabel = "",
  className = "",
  showMatchedQuestions = true,
  variant = "full",
}) {
  const isPreview = variant === "preview";
  const isDashboard = variant === "dashboard";
  const analytics = useMemo(() => computeQuestionSetAnalytics(questions), [questions]);
  const priorityTiers = useMemo(
    () => mergeAiQuestionPriorities(analytics.priorityTiers, aiReport?.questionPriorities),
    [analytics.priorityTiers, aiReport?.questionPriorities],
  );
  const outlook = scoreOutlookMeta(aiReport?.scoreOutlook);
  const { timeBudget } = priorityTiers;
  const examPrep = analytics.examPrep;
  const { coverageSimulator } = examPrep;

  const studyPlans = useMemo(
    () => resolveStudyPlans(aiReport, timeBudget, priorityTiers),
    [aiReport, timeBudget, priorityTiers],
  );

  const questionLabels = useMemo(
    () => buildQuestionLabelMap(questions, priorityTiers.order),
    [questions, priorityTiers.order],
  );

  const aiPrioritiesById = useMemo(() => {
    const map = {};
    for (const item of aiReport?.questionPriorities ?? []) {
      if (item?.questionId) map[item.questionId] = item;
    }
    return map;
  }, [aiReport?.questionPriorities]);

  const guidePanels = useMemo(
    () =>
      buildReportGuidePanels({
        aiReport,
        analytics,
        examPrep,
        questionLabels,
      }),
    [aiReport, analytics, examPrep, questionLabels],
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
        ? `This set needs ~${timeBudget.totalHours}h — tight for 1 day but workable in 2 days.`
        : `Full coverage needs ~${timeBudget.totalHours}h — use the 3-day plan and start with the high tier.`);

  return (
    <section
      className={`qs-report${isPreview ? " qs-report--preview" : ""}${isDashboard ? " qs-report--dashboard" : ""}${className ? ` ${className}` : ""}`}
      aria-label="Question set analytics report"
    >
      <header id={isDashboard ? "report-overview" : undefined} className="qs-report__hero">
        <div className="qs-report__hero-row">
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
        <p className="qs-report__summary">{replaceQuestionIdsInText(summary, questionLabels)}</p>
        <div className="qs-report__stats">
          <StatPill value={analytics.totalQuestions} label="Questions" />
          <StatPill value={analytics.totalMarks} label="Total marks" />
          <StatPill value={`${analytics.repeatRate}%`} label="Repeats" />
          <StatPill value={analytics.uniqueTopics} label="Topics" />
        </div>
        {(extractedTopics.length > 0 || extractedKeywords.length > 0) && (
          <div className="qs-report__terms">
            {extractedTopics.length > 0 && (
              <p>
                <strong>Topics:</strong> {extractedTopics.slice(0, 8).join(" · ")}
              </p>
            )}
            {extractedKeywords.length > 0 && (
              <p>
                <strong>Keywords:</strong> {extractedKeywords.slice(0, 8).join(" · ")}
              </p>
            )}
          </div>
        )}
      </header>

      {!isPreview && (
        <CoveragePanel
          coverageSimulator={coverageSimulator}
          sectionId={isDashboard ? "report-coverage" : undefined}
          className={isDashboard ? "qs-report__section--after-hero" : ""}
        />
      )}

      <section
        id={isDashboard ? "report-time" : undefined}
        className="qs-report__section qs-report__section--wide"
        aria-label="Time crunch"
      >
        <h3 className="qs-report__section-title">Time crunch — 1, 2, or 3 days</h3>
        <p className="qs-report__section-lead">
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
                {fits ? " · fits" : " · tight"}
              </span>
            );
          })}
        </div>
        <div className="qs-report__time-grid">
          <div className="qs-report__time-block qs-report__time-block--high">
            <span>Must do first</span>
            <strong>{formatStudyMinutes(timeBudget.highMinutes)}</strong>
            <em>{priorityTiers.high.length} questions</em>
          </div>
          <div className="qs-report__time-block qs-report__time-block--medium">
            <span>Do if time allows</span>
            <strong>{formatStudyMinutes(timeBudget.mediumMinutes)}</strong>
            <em>{priorityTiers.medium.length} questions</em>
          </div>
          <div className="qs-report__time-block qs-report__time-block--low">
            <span>Skim / skip last</span>
            <strong>{formatStudyMinutes(timeBudget.lowMinutes)}</strong>
            <em>{priorityTiers.low.length} questions</em>
          </div>
        </div>
      </section>

      <div id={isDashboard ? "report-priority" : undefined} className="qs-report__priority-columns">
        <PriorityQuestionList tier="high" items={priorityTiers.high} questionLabels={questionLabels} />
        <PriorityQuestionList tier="medium" items={priorityTiers.medium} questionLabels={questionLabels} />
        <PriorityQuestionList tier="low" items={priorityTiers.low} questionLabels={questionLabels} />
      </div>

      <div id={isDashboard ? "report-breakdown" : undefined} className="qs-report__breakdown-row">
        <MiniBars title="Marks breakdown" items={analytics.marksBreakdown} labelKey="label" />
        <MiniBars title="Question types" items={analytics.typeBreakdown} labelKey="label" />
        <TopicWeightMini topics={analytics.topicBreakdown} />
      </div>

      {!isPreview && (
        <StudyPlansPanel
          studyPlans={studyPlans}
          questionLabels={questionLabels}
          sectionId={isDashboard ? "report-plans" : undefined}
        />
      )}

      {guidePanels.length > 0 && (
        <GuideTabsPanel panels={guidePanels} sectionId={isDashboard ? "report-guide" : undefined} />
      )}

      {showMatchedQuestions && (
        <div id={isDashboard ? "report-questions" : undefined}>
          <ReportMatchedQuestions
            questions={questions}
            priorityTiers={priorityTiers}
            aiPrioritiesById={aiPrioritiesById}
          />
        </div>
      )}
    </section>
  );
}
