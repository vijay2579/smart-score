import { useState } from "react";
import { getQuestionFigureSources, visualTypeLabel } from "../../utils/questionFigures";
import "../../styles/core/QuestionFigureImages.scss";

function isSafeNonPdfFigureUrl(url) {
  if (typeof url !== "string") return false;
  const clean = url.trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes("/question-papers/") || /\.pdf(\?|$|#)/.test(clean)) return false;
  return true;
}

function StoredFigure({ image, size }) {
  const [failed, setFailed] = useState(false);
  const label = image.alt || visualTypeLabel(image.type);

  if (failed) return null;

  return (
    <figure className={`question-figure question-figure--${size}`}>
      {label && <figcaption className="question-figure__caption">{label}</figcaption>}
      <img
        src={image.url}
        alt={label || "Question figure"}
        className="question-figure__img"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </figure>
  );
}

export default function QuestionFigureImages({ content, size = "sm" }) {
  const { storedImages } = getQuestionFigureSources(content);
  const safeImages = storedImages.filter((image) => isSafeNonPdfFigureUrl(image?.url));

  if (safeImages.length === 0) return null;

  return (
    <div className="question-figure-list">
      {safeImages.map((image, index) => (
        <StoredFigure key={image.url || index} image={image} size={size} />
      ))}
    </div>
  );
}
