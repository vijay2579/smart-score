import PreviousAppearances from "./PreviousAppearances";
import BookmarkButton from "./BookmarkButton";
import ReportMetaTile from "../report/ReportMetaTile";
import QuestionText from "./QuestionText";
import { formatQuestionType, isCompoundQuestion } from "../../utils/questionContent";

const TIER_LABELS = {
  high: "High priority",
  medium: "Medium priority",
  low: "Lower priority",
};

export default function ReportQuestionItem({
  question,
  rank,
  tier,
  schemeIds,
  hideAppearances = false,
  omitListWrapper = false,
  pdfUrl = null,
}) {
  const marks = Number(question.marks) || 0;
  const typeLabel = formatQuestionType(question.question_type);
  const tierLabel = tier ? TIER_LABELS[tier] : null;

  const content = (
    <>
      <div className="qs-report__matched-item-head">
        <div className="qs-report__matched-meta">
          {rank != null && <span className="qs-report__matched-rank">{rank}</span>}
          {tierLabel && tier !== "high" && (
            <ReportMetaTile
              label={tierLabel}
              className={`qs-report__meta-tile--tier-${tier}`}
            />
          )}
          {marks > 0 && (
            <ReportMetaTile
              label={
                <>
                  <span className="qs-report__meta-tile-full">{marks} marks</span>
                  <span className="qs-report__meta-tile-compact">{marks} M</span>
                </>
              }
            />
          )}
          {Number(question.mergedQuestionCount) > 1 && (
            <ReportMetaTile
              label={`${question.mergedQuestionCount} similar entries combined`}
              hint="High-confidence duplicate entries are shown once. Marks use the highest-mark variant; repeat count uses the highest source count without summing overlapping records."
            />
          )}
          {typeLabel && <ReportMetaTile label={typeLabel} className="qs-report__meta-tile--type" />}
          {!hideAppearances ? (
            <PreviousAppearances
              question={question}
              chipClassName="qs-report__meta-tile qs-report__meta-tile--occurrence"
              historyChipClassName="qs-report__meta-tile qs-report__meta-tile--action qs-report__meta-tile--history"
              mobileHistoryClassName="qs-report__mobile-history"
              schemeIds={schemeIds}
            />
          ) : null}
          {isCompoundQuestion(question) && <ReportMetaTile label="Compound" />}
        </div>
        {question.id && <BookmarkButton questionId={question.id} variant="report" />}
      </div>

      {question.topic_name && (
        <p className="qs-report__matched-topic">{question.topic_name}</p>
      )}

      <div className="qs-report__matched-question">
        <QuestionText
          text={question.question_text}
          content={question.content}
          marks={question.marks}
          pdfUrl={pdfUrl}
          questionId={question.id}
          subjectId={question.subject_id}
          size="sm"
        />
      </div>
    </>
  );

  if (omitListWrapper) return content;

  return (
    <li id={question.id ? `question-${question.id}` : undefined} className="qs-report__matched-item">
      {content}
    </li>
  );
}
