import { getQuestionFigureSources } from "../../utils/questionFigures";
import QuestionFigureImages from "./QuestionFigureImages";
import QuestionTables from "./QuestionTables";
import "../../styles/core/QuestionMediaRow.scss";

function willShowFigures(content, pdfUrl, showFigures) {
  if (!showFigures) return false;

  const { storedImages, pdfVisuals } = getQuestionFigureSources(content);
  return storedImages.length > 0 || (pdfVisuals.length > 0 && Boolean(pdfUrl));
}

export default function QuestionMediaRow({
  tables = [],
  content,
  pdfUrl,
  size = "sm",
  showFigures = true,
}) {
  const hasTables = tables.length > 0;
  const hasFigures = willShowFigures(content, pdfUrl, showFigures);

  if (!hasTables && !hasFigures) return null;

  const variant = hasTables && hasFigures ? "split" : "single";

  return (
    <div className={`question-visual-row question-visual-row--${variant}`}>
      {hasTables && <QuestionTables tables={tables} size={size} />}
      {hasFigures && (
        <QuestionFigureImages content={content} pdfUrl={pdfUrl} size={size} />
      )}
    </div>
  );
}
