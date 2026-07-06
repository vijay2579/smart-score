import { richTextHasContent } from "../../utils/richText";

export function emptyAnswerPart() {
  return { label: "", marks: "", answer: "" };
}

/** Start with a single empty answer — no part labels or marks. */
export function initialAnswerPartsFromQuestion() {
  return [emptyAnswerPart()];
}

export function buildAnswerContentJson(parts) {
  const filtered = (parts ?? []).filter((part) => richTextHasContent(part.answer));
  return { parts: filtered };
}

export function sumAnswerMarks(parts) {
  return (parts ?? []).reduce((sum, part) => sum + (Number(part.marks) || 0), 0);
}

/** Flatten stored answer parts into one HTML string for display. */
export function answerHtmlFromParts(parts) {
  return (parts ?? [])
    .map((part) => part.answer)
    .filter(Boolean)
    .join("");
}

export function formatAnswerStatus(status) {
  const normalized = String(status ?? "").replace(/_/g, " ").trim();
  if (!normalized) return "";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}
