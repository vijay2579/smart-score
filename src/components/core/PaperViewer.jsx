import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useGetPaperQuestionsQuery } from "../../store/contentApi";
import { formatQuestionNumberLabel, groupPaperQuestions } from "../../utils/paperQuestions";
import Loader from "./Loader";
import ReportQuestionItem from "./ReportQuestionItem";
import SubjectPaywall from "./SubjectPaywall";
import AdSenseSlot from "./AdSenseSlot";
import { formatPaperLabel } from "../../utils/examVariant";
import { EMPTY_STATE } from "../../styles/ui";
import "../../styles/component/QuestionSetAnalyticsReport.scss";
import "../../styles/component/ReportQuestionList.scss";

const paperLabel = formatPaperLabel;

// Renders every question extracted from a specific past paper using the
// exact same clean card layout as Top Questions (ReportQuestionItem) so
// students get consistent scannability, marks pills, topic chips, and
// bookmarking across both pages.
export default function PaperViewer({ paperId, paper, subject }) {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const { hasAccess, isPaidSubject, pricing } = useSubjectAccess(subject?.id);
  const { freeQuestionsPerSection } = usePaywallSettings();
  const {
    data: appearances = [],
    isFetching: loadingQuestions,
    isError: questionsError,
    refetch: refetchQuestions,
  } = useGetPaperQuestionsQuery(paperId, {
    skip: !paperId,
  });

  if (loadingQuestions) {
    return (
      <div className={`${EMPTY_STATE} flex items-center justify-center`}>
        <Loader label="Loading paper…" />
      </div>
    );
  }
  if (questionsError) {
    return (
      <div className={EMPTY_STATE} role="alert">
        Couldn't load this paper's questions.
        <button
          type="button"
          onClick={() => refetchQuestions()}
          className="mt-3 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Try again
        </button>
      </div>
    );
  }
  if (appearances.length === 0) {
    return <div className={EMPTY_STATE}>No questions recorded for this paper yet.</div>;
  }

  const programLine = [profile?.program?.name, profile?.branch?.name].filter(Boolean).join(" — ");
  const sessionTitle = paperLabel(paper);
  const groups = groupPaperQuestions(appearances);
  const allItems = groups.flatMap((group) => group.items);
  const visibleItems = hasAccess ? allItems : allItems.slice(0, freeQuestionsPerSection);
  const isLocked = isPaidSubject && !hasAccess;
  const showPaywall = isLocked && allItems.length > 0;

  async function handleSharePaper() {
    const subjectTitle = subject?.full_name || subject?.canonical_name || "VTU Question Paper";
    const params = new URLSearchParams();
    if (subjectTitle && subjectTitle !== "VTU Previous Question Paper") params.set("title", subjectTitle);
    if (sessionTitle) params.set("session", sessionTitle);
    const qs = params.toString();
    const shareUrl = `${window.location.origin}/questions/browse-paper/${paperId}${qs ? `?${qs}` : ""}`;
    const previewLines = visibleItems
      .slice(0, 2)
      .map(({ appearance }, idx) => {
        const raw = String(appearance.question_text || appearance.question?.question_text || "")
          .replace(/\s+/g, " ")
          .trim();
        if (!raw) return "";
        const short = raw.length > 90 ? `${raw.slice(0, 90)}…` : raw;
        return `Q${idx + 1}. ${short}`;
      })
      .filter(Boolean);
    const shareText = [
      `${subjectTitle}${sessionTitle ? ` (${sessionTitle})` : ""} – VTU Past Paper on Smart Score:`,
      ...previewLines,
      `Read all ${allItems.length} questions on Smart Score:\n${shareUrl}`,
    ].join("\n");

    if (navigator.share) {
      try {
        await navigator.share({ title: `${subjectTitle} | Smart Score`, text: shareText, url: shareUrl });
        return;
      } catch {
        // Fall back to clipboard copy when share sheet is dismissed or unavailable.
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      showToast("Preview & link copied — paste in WhatsApp or any chat!");
    } catch {
      showToast("Copy this page link from your browser bar to share.");
    }
  }

  return (
    <div className="student-paper-view">
      <header className="student-paper-header">
        <div className="student-paper-header__main">
          <div className="student-paper-header__badges">
            {sessionTitle ? <span className="student-paper-header__session">{sessionTitle}</span> : null}
            <span className="student-paper-header__pill">
              {allItems.length} {allItems.length === 1 ? "Question" : "Questions"}
            </span>
            <span className="student-paper-header__pill">Time: 3 Hrs</span>
            <span className="student-paper-header__pill">Max. Marks: 100</span>
          </div>
          <h2 className="student-paper-header__title">
            {subject?.full_name || subject?.canonical_name}
          </h2>
          {programLine ? <p className="student-paper-header__sub">{programLine}</p> : null}
        </div>
        <button
          type="button"
          onClick={handleSharePaper}
          className="student-paper-header__pdf"
        >
          Share link ↗
        </button>
      </header>

      <div className="report-question-list-page">
        <div className="qs-report qs-report--question-list">
          <div role="list" className="qs-report__matched-list report-question-list">
            {visibleItems.map(({ appearance }, index) => {
              const qNumber = formatQuestionNumberLabel(appearance.question_number, index);
              const q = appearance.question || {};
              const questionObj = {
                id: q.id,
                subject_id: q.subject_id || subject?.id,
                question_text: appearance.question_text || q.question_text || "—",
                content: appearance.content || q.content,
                marks: q.marks ?? appearance.marks,
                question_type: q.question_type,
                difficulty: q.difficulty,
                topic_name: q.topic?.name || q.topic_name,
              };

              return (
                <div key={appearance.id} className="qs-report__matched-item-wrap">
                  <div
                    role="listitem"
                    id={q.id ? `question-${q.id}` : undefined}
                    className="qs-report__matched-item"
                  >
                    <ReportQuestionItem
                      omitListWrapper
                      question={questionObj}
                      rank={qNumber ? `Q${qNumber}` : index + 1}
                      hideAppearances
                    />
                  </div>
                  {index === 4 && visibleItems.length >= 8 ? (
                    <AdSenseSlot
                      placement="infeed"
                      slotOrder={2}
                      contextKey={`paper-mid:${paperId}`}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {showPaywall ? (
        <SubjectPaywall subject={subject} pricing={pricing} variant="preview" className="my-4" />
      ) : null}
    </div>
  );
}
