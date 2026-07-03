import { useGetPaperQuestionsQuery } from "../../store/contentApi";
import Loader from "./Loader";
import QuestionCard from "./QuestionCard";
import { CARD, EMPTY_STATE } from "../../styles/ui";

// Renders every question extracted from a specific paper, in original
// paper order, once a paper has been picked via `PaperPicker`.
export default function PaperViewer({ paperId }) {
  const { data: appearances = [], isFetching: loadingQuestions } = useGetPaperQuestionsQuery(paperId, {
    skip: !paperId,
  });

  if (loadingQuestions) {
    return (
      <div className={`${EMPTY_STATE} flex items-center justify-center`}>
        <Loader label="Loading paper…" />
      </div>
    );
  }
  if (appearances.length === 0) return <div className={EMPTY_STATE}>No questions recorded for this paper yet.</div>;

  return (
    <div className={CARD}>
      {appearances.map((appearance) => (
        <QuestionCard
          key={appearance.id}
          question={{
            id: appearance.question?.id,
            question_text: appearance.question_text || appearance.question?.question_text || "—",
            content: appearance.question?.content,
            marks: appearance.question?.marks,
            difficulty: appearance.question?.difficulty,
            topic_name: appearance.question?.topic?.name,
          }}
          showBookmark={Boolean(appearance.question?.id)}
        />
      ))}
    </div>
  );
}
