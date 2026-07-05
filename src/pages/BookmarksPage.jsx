import { useMemo } from "react";
import QuestionCard from "../components/core/QuestionCard";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useGetBookmarksQuery } from "../store/contentApi";
import { normalizeBookmarkQuestion } from "../utils/bookmarks";
import { BADGE, BADGE_VARIANTS, CONTENT_CARD_QUESTIONS } from "../styles/ui";

export default function BookmarksPage() {
  const { user } = useAuth();
  const { subject } = useSelectedSubject();
  const { data: bookmarks = [], isFetching } = useGetBookmarksQuery(user?.id, { skip: !user?.id });

  const subjectQuestions = useMemo(() => {
    if (!subject) return [];
    return bookmarks
      .map((bookmark) => normalizeBookmarkQuestion(bookmark.question))
      .filter((question) => question?.subject_id === subject.id);
  }, [bookmarks, subject]);

  const { filteredQuestions } = useFacetedQuestionFilters(subjectQuestions);

  const visibleBookmarks = useMemo(
    () =>
      bookmarks.filter((bookmark) => {
        const question = normalizeBookmarkQuestion(bookmark.question);
        return question?.subject_id === subject?.id && filteredQuestions.some((q) => q.id === question.id);
      }),
    [bookmarks, subject, filteredQuestions],
  );

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading starred questions…"
      noSubjectMessage="Select a subject to browse your starred questions."
      emptyMessage="Nothing starred yet — tap the ★ on any question to save it here for revision."
      filteredEmptyMessage="No starred questions match the selected filters."
      hasSourceItems={subjectQuestions.length > 0}
      hasVisibleItems={visibleBookmarks.length > 0}
    >
      <div className={`${CONTENT_CARD_QUESTIONS} question-list`}>
        {visibleBookmarks.map((bookmark) => {
          const question = normalizeBookmarkQuestion(bookmark.question);
          if (!question) return null;
          return (
            <QuestionCard
              key={bookmark.id}
              question={question}
              extraBadges={
                question.topic?.subject?.canonical_name ? (
                  <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>
                    {question.topic.subject.canonical_name}
                  </span>
                ) : null
              }
            />
          );
        })}
      </div>
    </QuestionListPageShell>
  );
}
