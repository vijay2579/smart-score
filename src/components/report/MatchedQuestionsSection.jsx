import ReportQuestionList from "./ReportQuestionList";

export default function MatchedQuestionsSection({
  questions = [],
  priorityTiers,
  aiPrioritiesById = {},
  sectionId,
}) {
  if (questions.length === 0) return null;

  return (
    <section
      id={sectionId}
      className="qs-report__section qs-report__section--wide qs-report__matched"
      aria-label="Matched questions"
    >
      <h3 className="qs-report__section-title">Matched questions</h3>
      <div className="report-question-list-page">
        <ReportQuestionList
          questions={questions}
          priorityTiers={priorityTiers}
          aiPrioritiesById={aiPrioritiesById}
        />
      </div>
    </section>
  );
}
