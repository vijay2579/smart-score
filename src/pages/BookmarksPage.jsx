import { useAuth } from "../hooks/useAuth";
import QuestionCard from "../components/core/QuestionCard";
import { useGetBookmarksQuery } from "../store/contentApi";
import { BADGE, BADGE_VARIANTS, CARD, EMPTY_STATE, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";

export default function BookmarksPage() {
  const { user } = useAuth();
  const { data: bookmarks = [], isFetching } = useGetBookmarksQuery(user?.id, { skip: !user?.id });

  return (
    <div className={PAGE_CONTAINER}>
      <h1 className={PAGE_TITLE}>Bookmarks</h1>
      <p className={PAGE_SUBTITLE}>Questions you&apos;ve saved for focused revision, across every subject.</p>

      <div className="mt-6">
        {isFetching && <div className={EMPTY_STATE}>Loading bookmarks…</div>}
        {!isFetching && bookmarks.length === 0 && (
          <div className={EMPTY_STATE}>
            You haven&apos;t bookmarked anything yet. Tap the star on any question to save it here.
          </div>
        )}
        {!isFetching && bookmarks.length > 0 && (
          <div className={CARD}>
            {bookmarks.map((bookmark) => {
              const question = bookmark.question;
              if (!question) return null;
              return (
                <QuestionCard
                  key={bookmark.id}
                  question={{ ...question, topic_name: question.topic?.name }}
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
      </div>
    </div>
  );
}
