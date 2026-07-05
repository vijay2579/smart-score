import { formatStudyMinutes, STUDY_PLAN_HORIZONS } from "../../utils/questionSetAnalytics";
import { replaceQuestionIdsInText } from "../../utils/questionContent";

export default function ReportTimeCrunchSection({
  timeCrunchLine,
  timeBudget,
  priorityTiers,
  questionLabels,
  sectionId,
}) {
  return (
    <section
      id={sectionId}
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
  );
}
