import { useState } from "react";
import { STUDY_PLAN_HORIZONS } from "../../utils/questionSetAnalytics";
import { replaceQuestionIdsInText } from "../../utils/questionContent";
import ReportTabShell from "./ReportTabShell";

export default function StudyPlansPanel({ studyPlans, questionLabels, sectionId }) {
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
