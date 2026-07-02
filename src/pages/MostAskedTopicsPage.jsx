import { useState } from "react";
import AccordionRow from "../components/core/AccordionRow";
import QuestionCard from "../components/core/QuestionCard";
import SubjectPicker from "../components/core/SubjectPicker";
import { useGetMostAskedTopicsQuery, useGetQuestionsByTopicQuery } from "../store/contentApi";
import { CARD, EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

// One accordion row: the header (topic, appearances, distinct question
// count) is always visible; expanding it loads and shows every
// question under that topic, rendered with the exact same
// `QuestionCard` used on Most Appeared Questions.
function TopicRow({ topic, rank, maxAppearances, isOpen, onToggle }) {
  const { data: questions = [], isFetching } = useGetQuestionsByTopicQuery(
    { topicId: topic.id, topicName: topic.name },
    { skip: !isOpen },
  );

  return (
    <AccordionRow
      rank={rank}
      title={topic.name}
      badgeText={`${topic.totalAppearances} appearances`}
      progressRatio={topic.totalAppearances / maxAppearances}
      subtitle={`${topic.questionCount} distinct questions`}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {isFetching && <p className="py-3 text-sm text-slate-500">Loading questions…</p>}
      {!isFetching && questions.length === 0 && (
        <div className={EMPTY_STATE}>No questions found for this topic yet.</div>
      )}
      {!isFetching &&
        questions.length > 0 &&
        questions.map((question, index) => (
          <QuestionCard key={question.id} question={question} rank={index + 1} />
        ))}
    </AccordionRow>
  );
}

export default function MostAskedTopicsPage() {
  const [subject, setSubject] = useState(null);
  const [expandedTopicId, setExpandedTopicId] = useState(null);
  const { data: topics = [], isFetching } = useGetMostAskedTopicsQuery(subject?.id, {
    skip: !subject?.id,
  });

  const maxAppearances = topics[0]?.totalAppearances || 1;

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker
        onChange={(value) => {
          setSubject(value);
          setExpandedTopicId(null);
        }}
      />

      <div className="mt-6">
        {!subject && <div className={EMPTY_STATE}>Pick a subject above to see its most asked topics.</div>}
        {subject && isFetching && <div className={EMPTY_STATE}>Loading topics…</div>}
        {subject && !isFetching && topics.length === 0 && (
          <div className={EMPTY_STATE}>No topics found for this subject yet.</div>
        )}
        {subject && !isFetching && topics.length > 0 && (
          <div className={CARD}>
            {topics.map((topic, index) => (
              <TopicRow
                key={topic.id}
                topic={topic}
                rank={index + 1}
                maxAppearances={maxAppearances}
                isOpen={expandedTopicId === topic.id}
                onToggle={() => setExpandedTopicId((current) => (current === topic.id ? null : topic.id))}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
