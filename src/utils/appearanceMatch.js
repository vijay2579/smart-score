function normalizedQuestionText(value) {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

function validSimilarityScore(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : null;
}

/**
 * Resolve a previous-appearance match score without treating the question
 * relationship itself as proof of an exact wording match. A canonical
 * question can have approximate appearances, so exactness requires direct
 * non-empty wording evidence from both rows.
 *
 * @returns {number|null} A score in [0, 1], or null when no trustworthy score exists.
 */
export function getAppearanceMatchScore(appearance, question) {
  const appearanceText = normalizedQuestionText(appearance?.question_text);
  const questionText = normalizedQuestionText(question?.question_text);

  if (appearanceText && questionText && appearanceText === questionText) return 1;
  return validSimilarityScore(appearance?.similarity_score);
}

export { normalizedQuestionText };
