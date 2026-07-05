import { STUDY_PLAN_HORIZONS } from "../../utils/questionSetAnalytics";
import { replaceQuestionIdsInText } from "../../utils/questionContent";

export default function ReportTimeCrunchSection({
  timeCrunchLine,
  timeBudget,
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
    </section>
  );
}
