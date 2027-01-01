import { getQuestionFigureSources } from "../../utils/questionFigures";
import QuestionFigureImages from "./QuestionFigureImages";
import QuestionTables from "./QuestionTables";
import "../../styles/core/QuestionMediaRow.scss";

function willShowFigures(content, showFigures) {
  if (!showFigures) return false;

  const { storedImages } = getQuestionFigureSources(content);
  return storedImages.some((image) => {
    const clean = typeof image?.url === "string" ? image.url.trim().toLowerCase() : "";
    return Boolean(clean) && !clean.includes("/question-papers/") && !/\.pdf(\?|$|#)/.test(clean);
  });
}

export default function QuestionMediaRow({
  tables = [],
  content,
  size = "sm",
  showFigures = true,
}) {
  const hasTables = tables.length > 0;
  const hasFigures = willShowFigures(content, showFigures);

  if (!hasTables && !hasFigures) return null;

  const variant = hasTables && hasFigures ? "split" : "single";

  return (
    <div className={`question-visual-row question-visual-row--${variant}`}>
      {hasTables && <QuestionTables tables={tables} size={size} />}
      {hasFigures && (
        <QuestionFigureImages content={content} size={size} />
      )}
    </div>
  );
}
