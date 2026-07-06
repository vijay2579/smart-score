import PreviousAppearances from "./PreviousAppearances";
import BookmarkButton from "./BookmarkButton";
import ReportMetaTile from "../report/ReportMetaTile";
import QuestionText from "./QuestionText";
import LecturerAnswerComposerSlot from "../lecturer/LecturerAnswerComposerSlot";
import LecturerAnswersSlot from "../lecturer/LecturerAnswersSlot";
import { formatQuestionType, isCompoundQuestion } from "../../utils/questionContent";
import { formatStudyMinutes } from "../../utils/questionSetAnalytics";

const TIER_LABELS = {
  high: "Must do first",
  medium: "Do if time allows",
  low: "Skim / skip last",
};

export default function ReportQuestionItem({
  question,
  rank,
  tier,
  studyMinutes,
  howToAnswer,
  subjectId,
}) {
  const marks = Number(question.marks) || 0;
  const typeLabel = formatQuestionType(question.question_type);
  const tierLabel = tier ? TIER_LABELS[tier] : null;

  return (
    <li id={question.id ? `question-${question.id}` : undefined} className="qs-report__matched-item">
      <div className="qs-report__matched-item-head">
        <div className="qs-report__matched-meta">
          {rank != null && <span className="qs-report__matched-rank">{rank}</span>}
          {tierLabel && (
            <ReportMetaTile
              label={tierLabel}
              className={`qs-report__meta-tile--tier-${tier}`}
            />
          )}
          {marks > 0 && <ReportMetaTile label={`${marks} marks`} />}
          {typeLabel && <ReportMetaTile label={typeLabel} />}
          <PreviousAppearances
            question={question}
            chipClassName="qs-report__meta-tile"
            historyChipClassName="qs-report__meta-tile qs-report__meta-tile--action"
            mobileHistoryClassName="qs-report__mobile-history"
          />
          {isCompoundQuestion(question) && <ReportMetaTile label="Compound" />}
          {studyMinutes != null && <ReportMetaTile label={formatStudyMinutes(studyMinutes)} />}
          {howToAnswer && (
            <ReportMetaTile
              label="How to answer"
              hint={howToAnswer}
              className="qs-report__meta-tile--guide"
            />
          )}
        </div>
        {question.id && <BookmarkButton questionId={question.id} variant="report" />}
      </div>

      {question.topic_name && (
        <p className="qs-report__matched-topic">{question.topic_name}</p>
      )}

      <div className="qs-report__matched-question-row">
        <div className="qs-report__matched-question">
          <QuestionText
            text={question.question_text}
            content={question.content}
            marks={question.marks}
            size="sm"
          />
        </div>
        {question.id && subjectId ? (
          <LecturerAnswerComposerSlot question={question} subjectId={subjectId} />
        ) : null}
      </div>

      {question.id && subjectId ? (
        <LecturerAnswersSlot questionId={question.id} subjectId={subjectId} />
      ) : null}
    </li>
  );
}
