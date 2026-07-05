import { useMemo } from "react";
import ReportQuestionList from "../components/report/ReportQuestionList";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useGetBookmarksQuery } from "../store/contentApi";
import { normalizeBookmarkQuestion } from "../utils/bookmarks";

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

  return (
    <QuestionListPageShell
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading starred questions…"
      noSubjectMessage="Select a subject to browse your starred questions."
      emptyMessage="Nothing starred yet — tap the ★ on any question to save it here for revision."
      filteredEmptyMessage="No starred questions match the selected filters."
      hasSourceItems={subjectQuestions.length > 0}
      hasVisibleItems={filteredQuestions.length > 0}
    >
      <div className="report-question-list-page">
        <ReportQuestionList questions={filteredQuestions} showRank={false} />
      </div>
    </QuestionListPageShell>
  );
}
