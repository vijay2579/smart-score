import { renderQuestionMathHtml, questionTextHasMath } from "../../utils/questionMath";
import "katex/dist/katex.min.css";
import "../../styles/core/QuestionMathText.scss";

export default function QuestionMathText({ text, as: Tag = "span", className = "" }) {
  if (!text) return null;

  if (!questionTextHasMath(text)) {
    return (
      <Tag className={`question-math-text whitespace-pre-line ${className}`.trim()}>{text}</Tag>
    );
  }

  return (
    <Tag
      className={`question-math-text whitespace-pre-line ${className}`.trim()}
      dangerouslySetInnerHTML={{ __html: renderQuestionMathHtml(text) }}
    />
  );
}
