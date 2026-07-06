import { sanitizeAnswerHtml } from "../../utils/sanitizeHtml";
import { richTextHasContent } from "../../utils/richText";
import "../../styles/component/LecturerAnswerBody.scss";

export default function LecturerAnswerBody({ html, className = "", emptyMessage = null }) {
  if (!richTextHasContent(html)) {
    if (!emptyMessage) return null;
    return <p className={`lecturer-answer-body__empty${className ? ` ${className}` : ""}`}>{emptyMessage}</p>;
  }

  const safeHtml = sanitizeAnswerHtml(html);

  return (
    <div
      className={`lecturer-answer-body${className ? ` ${className}` : ""}`}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}
