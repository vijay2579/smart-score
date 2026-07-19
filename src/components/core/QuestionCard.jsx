import BookmarkButton from "./BookmarkButton";
import PreviousAppearances from "./PreviousAppearances";
import QuestionText from "./QuestionText";
import "../../styles/core/QuestionCard.scss";

function rankModifiers(rank) {
  if (rank === 1) return { card: "question-card--rank-1", badge: "question-card__rank--gold" };
  if (rank === 2) return { card: "question-card--rank-2", badge: "question-card__rank--silver" };
  if (rank === 3) return { card: "question-card--rank-3", badge: "question-card__rank--bronze" };
  return { card: "", badge: "" };
}

// Reusable question row shared by Most Appeared Questions, Predicted
// Questions, the paper viewer, and Bookmarks. `extraBadges` lets each
// page attach page-specific context (e.g. a prediction score chip)
// without this component needing to know about every caller.
// `paperStyle` swaps the rank badge + marks pill for a plain, serif
// heading line and hides "Previous Appearances" — used on the Paper
// Archive so a browsed paper reads like the real thing instead of a
// dashboard-style list. For a split (lettered) question, pass
// `groupLabel` ("1.", hanging in the left gutter — empty string for
// every row after the first so the column still lines up) and
// `subLabel` ("a)"/"b)"/...) instead of `rank`; `hideDivider` drops the
// row separator between two sub-parts of the same question.
export default function QuestionCard({
  question,
  rank,
  groupLabel,
  subLabel,
  extraBadges,
  showBookmark = true,
  paperStyle = false,
  hideDivider = false,
  pdfUrl,
}) {
  const isSplitPart = paperStyle && groupLabel != null;
  const paddingClass = paperStyle ? (hideDivider ? "pt-5 pb-1.5" : "py-5") : "";
  const rankStyle = !paperStyle && rank != null ? rankModifiers(rank) : { card: "", badge: "" };

  if (paperStyle) {
    return (
      <div className={`border-b border-slate-100 ${hideDivider ? "border-b-0" : ""} ${paddingClass} last:border-0`}>
        <div className="flex items-start gap-3">
          {isSplitPart && (
            <span className="mt-0.5 w-6 shrink-0 text-right font-serif text-[15px] font-bold text-slate-900">
              {groupLabel}
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-serif text-[15px] font-bold text-slate-900">{subLabel ?? `${rank ?? "—"}.`}</span>
              {question.marks != null && (
                <span className="shrink-0 font-serif text-sm font-semibold text-slate-500">
                  [{question.marks} Marks]
                </span>
              )}
            </div>

            <QuestionText
              text={question.question_text}
              content={question.content}
              pdfUrl={pdfUrl}
              questionId={question.id}
              subjectId={question.subject_id}
              className="mt-1 font-serif"
            />
          </div>

          {showBookmark && <BookmarkButton questionId={question.id} />}
        </div>
      </div>
    );
  }

  return (
    <article id={question.id ? `question-${question.id}` : undefined} className={`question-card ${rankStyle.card}`}>
      <div className="question-card__row">
        {rank != null && (
          <span className={`question-card__rank ${rankStyle.badge}`}>{rank}</span>
        )}

        <div className="question-card__main">
        <QuestionText
          text={question.question_text}
          content={question.content}
          marks={question.marks}
          pdfUrl={pdfUrl}
          questionId={question.id}
          subjectId={question.subject_id}
          className="question-card__text"
        />

          <div className="question-card__meta">
            {question.topic_name && (
              <span className="question-card__chip">{question.topic_name}</span>
            )}
            {question.marks != null && (
              <span className="question-card__chip">{question.marks} marks</span>
            )}
            {question.difficulty && (
              <span className="question-card__chip">{question.difficulty}</span>
            )}
            {extraBadges}
            <PreviousAppearances question={question} />
          </div>
        </div>

        {showBookmark && <BookmarkButton questionId={question.id} prominent />}
      </div>
    </article>
  );
}
