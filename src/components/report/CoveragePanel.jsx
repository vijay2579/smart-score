export default function CoveragePanel({ coverageSimulator, sectionId, className = "" }) {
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
