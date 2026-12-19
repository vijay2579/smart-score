import { useMemo } from "react";
import ReportQuestionList from "../components/report/ReportQuestionList";
import QuestionListPageShell from "../components/core/QuestionListPageShell";
import LockedSubjectPaywallFooter from "../components/core/LockedSubjectPaywallFooter";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetBookmarksQuery } from "../store/contentApi";
import { isSubjectPreviewLocked } from "../utils/subjectAccessDisplay";
import { normalizeBookmarkQuestion } from "../utils/bookmarks";

export default function BookmarksPage() {
  const { user } = useAuth();
  const { subject } = useSelectedSubject();
  const { freeQuestionLimit } = usePaywallSettings();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const { data: bookmarks = [], isFetching, isError, refetch } = useGetBookmarksQuery(user?.id, { skip: !user?.id });
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });

  const subjectQuestions = useMemo(() => {
    if (!subject) return [];
    return bookmarks
      .map((bookmark) => normalizeBookmarkQuestion(bookmark.question))
      .filter((question) => question?.subject_id === subject.id);
  }, [bookmarks, subject]);

  const workingQuestions = useMemo(
    () => (isLocked ? subjectQuestions.slice(0, freeQuestionLimit) : subjectQuestions),
    [isLocked, subjectQuestions, freeQuestionLimit],
  );
  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);

  return (
    <QuestionListPageShell
      isError={isError}
      onRetry={refetch}
      subject={subject}
      isLoading={isFetching}
      loadingLabel="Loading starred questions…"
      noSubjectMessage="Select a subject to browse your starred questions."
      emptyMessage="Nothing starred yet — tap the ★ on any question to save it here for revision."
      filteredEmptyMessage="No starred questions match the selected filters."
      hasSourceItems={subjectQuestions.length > 0}
      hasVisibleItems={filteredQuestions.length > 0}
      footer={
        <LockedSubjectPaywallFooter
          subject={subject}
          pricing={pricing}
          isLocked={isLocked}
          visible={filteredQuestions.length > 0}
        />
      }
    >
      <div className="report-question-list-page">
        <ReportQuestionList questions={filteredQuestions} showRank={false} />
      </div>
    </QuestionListPageShell>
  );
}
