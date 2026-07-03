import { parseQuestionContent } from "../../utils/questionContent";

const TEXT_SIZE = {
  sm: "text-sm font-medium text-slate-900",
  xs: "text-xs leading-relaxed text-slate-600",
};

const NORMAL_TEXT_SIZE = {
  sm: "text-sm font-normal text-slate-900",
  xs: "text-xs leading-relaxed font-normal text-slate-600",
};

const LABEL_SIZE = {
  sm: "text-sm font-semibold text-slate-500",
  xs: "text-xs font-semibold text-slate-400",
};

const LABEL_WIDTH = {
  sm: "w-6",
  xs: "w-5",
};

const MARKS_SIZE = {
  sm: "text-xs font-semibold text-slate-500",
  xs: "text-[11px] font-semibold text-slate-400",
};

// Renders a question's text — plain strings are shown as-is; a
// structured, multi-part question (shared context/schema, an
// instruction, and a lettered list of sub-questions) is broken out
// into its pieces, formatted to read like the original paper: schema
// lines as plain text (not a "code block"), a fixed-width label column
// so a wrapped sub-part's second line hangs under its own text rather
// than the label, and the total marks in parentheses at the
// bottom-right when no sub-part already carries its own. The
// structured shape normally lives in the question's own `content`
// jsonb column (preferred here) — `text` is only used as a fallback,
// either as plain wording or, for older rows, JSON encoded straight
// into `question_text`. `size` mirrors where this shows up: "sm" for
// a question's main heading, "xs" for the smaller, secondary wording
// shown per past appearance.
export default function QuestionText({ text, content, size = "sm", marks, className = "" }) {
  const structured = parseQuestionContent(content) ?? parseQuestionContent(text);

  if (!structured) {
    return <p className={`${TEXT_SIZE[size]} ${className}`}>{text}</p>;
  }

  const { stem, context, instruction, sub_parts: subParts = [] } = structured;
  const hasPerPartMarks = subParts.some((part) => part.marks != null);

  return (
    <div className={`space-y-1.5 ${className}`}>
      {stem && <p className={TEXT_SIZE[size]}>{stem}</p>}

      {context && <p className={`${TEXT_SIZE[size]} whitespace-pre-line`}>{context}</p>}

      {instruction && <p className={TEXT_SIZE[size]}>{instruction}</p>}

      {subParts.length > 0 && (
        <ol className="space-y-1">
          {subParts.map((part, index) => (
            <li key={part.label ?? index} className="flex gap-1.5">
              <span className={`${LABEL_WIDTH[size]} shrink-0 ${LABEL_SIZE[size]}`}>
                {part.label ? `${part.label})` : `${index + 1}.`}
              </span>
              <span className={NORMAL_TEXT_SIZE[size]}>
                {part.text}
                {part.marks != null && (
                  <span className={`ml-1.5 whitespace-nowrap ${MARKS_SIZE[size]}`}>({part.marks} Marks)</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}

      {marks != null && !hasPerPartMarks && (subParts.length > 0 || instruction || context) && (
        <p className={`text-right ${MARKS_SIZE[size]}`}>({marks} Marks)</p>
      )}
    </div>
  );
}
