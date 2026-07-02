import { useState } from "react";
import SubjectPicker from "../components/core/SubjectPicker";
import QuestionCard from "../components/core/QuestionCard";
import { useGetPredictedQuestionsQuery } from "../store/contentApi";
import { BADGE, BADGE_VARIANTS, CARD, EMPTY_STATE, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";

export default function PredictedQuestionsPage() {
  const [subject, setSubject] = useState(null);
  const { data, isFetching } = useGetPredictedQuestionsQuery(subject?.id, { skip: !subject?.id });
  const questions = data?.questions ?? [];

  return (
    <div className={PAGE_CONTAINER}>
      <h1 className={PAGE_TITLE}>Predicted High-Probability Questions</h1>
      <p className={PAGE_SUBTITLE}>
        Blends each question&apos;s AI importance score with a &quot;due to repeat&quot; signal — questions
        asked more than once that were skipped in the most recent paper.
        {data?.latestYear ? ` Most recent paper on record: ${data.latestYear}.` : ""}
      </p>

      <SubjectPicker onChange={setSubject} className="mt-6" />

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Pick a subject above to see predicted questions.</div>}
        {subject && isFetching && <div className={EMPTY_STATE}>Crunching predictions…</div>}
        {subject && !isFetching && questions.length === 0 && (
          <div className={EMPTY_STATE}>Not enough data to predict questions for this subject yet.</div>
        )}
        {subject && !isFetching && questions.length > 0 && (
          <div className={CARD}>
            {questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                question={question}
                rank={index + 1}
                extraBadges={
                  question.isDue ? (
                    <span className={`${BADGE} ${BADGE_VARIANTS.amber}`}>Due to repeat</span>
                  ) : null
                }
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
