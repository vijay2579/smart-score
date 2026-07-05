import { useEffect, useMemo, useState } from "react";
import QuestionText from "./QuestionText";
import { formatQuestionPreview, formatQuestionType, isCompoundQuestion } from "../../utils/questionContent";
import { formatStudyMinutes } from "../../utils/questionSetAnalytics";
import { buildStudyAnswerGuide } from "../../utils/studyAnswerGuide";
import { supabase } from "../../utils/supabase";

function tierLabel(tier) {
  switch (tier) {
    case "high":
      return "Must do first";
    case "medium":
      return "Do if time allows";
    default:
      return "Skim / skip last";
  }
}

export default function ReportMatchedQuestions({
  questions = [],
  priorityTiers,
  aiPrioritiesById = {},
}) {
  const [solutionsById, setSolutionsById] = useState({});

  useEffect(() => {
    if (!questions.length) return undefined;

    let cancelled = false;
    const ids = questions.map((q) => q.id).filter(Boolean);

    supabase
      .from("question_solution")
      .select("question_id, solution_text")
      .in("question_id", ids)
      .then(({ data }) => {
        if (cancelled) return;
        const map = {};
        for (const row of data ?? []) {
          if (row.solution_text) map[row.question_id] = row.solution_text;
        }
        setSolutionsById(map);
      });

    return () => {
      cancelled = true;
    };
  }, [questions]);

  const tierById = useMemo(() => {
    const map = new Map();
    for (const tier of ["high", "medium", "low"]) {
      for (const item of priorityTiers?.[tier] ?? []) {
        map.set(item.id, tier);
      }
    }
    return map;
  }, [priorityTiers]);

  const orderedQuestions = useMemo(() => {
    const order = priorityTiers?.order?.length
      ? priorityTiers.order
      : questions.map((q) => q.id);
    const byId = new Map(questions.map((q) => [q.id, q]));
    return order.map((id) => byId.get(id)).filter(Boolean);
  }, [questions, priorityTiers?.order]);

  if (orderedQuestions.length === 0) return null;

  return (
    <section className="qs-report__matched" aria-label="Matched questions with study answers">
      <header className="qs-report__matched-head">
        <h3 className="qs-report__section-title">Matched questions & study answers</h3>
        <p className="qs-report__matched-lead">
          Full questions in priority order. Answer outlines follow mark weight — use bullet structure in
          the exam.
        </p>
      </header>

      <ol className="qs-report__matched-list">
        {orderedQuestions.map((question, index) => {
          const tier = tierById.get(question.id) || "low";
          const aiReason = aiPrioritiesById[question.id]?.reason;
          const answerBullets = buildStudyAnswerGuide({
            question,
            aiReason,
            solutionText: solutionsById[question.id],
          });
          const typeLabel = formatQuestionType(question.question_type);
          const occurrence = Number(question.occurrence_count) || 0;
          const studyMinutes =
            priorityTiers?.high?.find((q) => q.id === question.id)?.studyMinutes ??
            priorityTiers?.medium?.find((q) => q.id === question.id)?.studyMinutes ??
            priorityTiers?.low?.find((q) => q.id === question.id)?.studyMinutes ??
            null;

          return (
            <li key={question.id} id={`question-${question.id}`} className="qs-report__matched-item">
              <header className="qs-report__matched-item-head">
                <span className="qs-report__matched-rank">{index + 1}</span>
                <div className="qs-report__matched-meta">
                  <span className={`qs-report__matched-tier qs-report__matched-tier--${tier}`}>
                    {tierLabel(tier)}
                  </span>
                  <span className="qs-report__matched-chip">{Number(question.marks) || 0} marks</span>
                  {typeLabel && <span className="qs-report__matched-chip">{typeLabel}</span>}
                  {occurrence > 1 && (
                    <span className="qs-report__matched-chip qs-report__matched-chip--repeat">
                      {occurrence}× repeat
                    </span>
                  )}
                  {isCompoundQuestion(question) && (
                    <span className="qs-report__matched-chip">Compound</span>
                  )}
                  {studyMinutes != null && (
                    <span className="qs-report__matched-chip">{formatStudyMinutes(studyMinutes)}</span>
                  )}
                </div>
              </header>

              {question.topic_name && (
                <p className="qs-report__matched-topic">{question.topic_name}</p>
              )}

              <div className="qs-report__matched-question">
                <QuestionText
                  text={question.question_text}
                  content={question.content}
                  marks={question.marks}
                  size="sm"
                />
              </div>

              <div className="qs-report__answer">
                <h4 className="qs-report__answer-title">
                  How to answer ({Number(question.marks) || "?"} marks)
                </h4>
                <ul className="qs-report__answer-list">
                  {answerBullets.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {!solutionsById[question.id] && (
                  <p className="qs-report__answer-note">
                    Outline sized to marks{aiReason ? " · includes AI priority note" : ""}.
                    {formatQuestionPreview(question, 80) ? ` Focus: ${formatQuestionPreview(question, 80)}` : ""}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
