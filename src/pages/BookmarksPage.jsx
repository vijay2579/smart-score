import PageShell from "../components/core/PageShell";
import { useMemo } from "react";
import Loader from "../components/core/Loader";
import QuestionCard from "../components/core/QuestionCard";
import { useAuth } from "../hooks/useAuth";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useGetBookmarksQuery } from "../store/contentApi";
import { normalizeBookmarkQuestion } from "../utils/bookmarks";
import { BADGE, BADGE_VARIANTS, CONTENT_CARD_QUESTIONS, EMPTY_STATE } from "../styles/ui";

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

  const filteredBookmarkIds = useMemo(
    () => new Set(filteredQuestions.map((question) => question.id)),
    [filteredQuestions],
  );

  const visibleBookmarks = useMemo(
    () =>
      bookmarks.filter((bookmark) => {
        const question = normalizeBookmarkQuestion(bookmark.question);
        return question?.subject_id === subject?.id && filteredBookmarkIds.has(question.id);
      }),
    [bookmarks, subject, filteredBookmarkIds],
  );

  return (
    <PageShell>
      {!subject && (
        <div className={EMPTY_STATE}>Select a subject to browse your saved questions.</div>
      )}
      {subject && isFetching && (
        <div className={`${EMPTY_STATE} flex items-center justify-center`}>
          <Loader label="Loading bookmarks…" />
        </div>
      )}
      {subject && !isFetching && subjectQuestions.length === 0 && (
        <div className={EMPTY_STATE}>
          Nothing saved for this subject yet — tap the star on any question to keep it here.
        </div>
      )}
      {subject && !isFetching && subjectQuestions.length > 0 && visibleBookmarks.length === 0 && (
        <div className={EMPTY_STATE}>No saved questions match the selected filters.</div>
      )}
      {subject && !isFetching && visibleBookmarks.length > 0 && (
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
      )}
    </PageShell>
  );
}
