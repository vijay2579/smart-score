import { formatQuestionType } from "./questionContent";

function splitToBullets(text) {
  if (!text || typeof text !== "string") return [];

  const lines = text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((line) => line.replace(/^[\s•\-*\d.)]+/, "").trim())
    .filter((line) => line.length > 2);

  return lines.length > 0 ? lines : [text.trim()];
}

/** Normalize hint content for popover bullet lists. */
export function normalizeHintBullets(hint) {
  if (Array.isArray(hint)) {
    return hint.map((line) => String(line).trim()).filter(Boolean);
  }
  if (!hint) return [];
  return splitToBullets(String(hint));
}

function marksStructureGuide(marks, typeLabel, topic) {
  const topicRef = topic ? ` on ${topic}` : "";

  if (marks <= 2) {
    return [
      `State the core fact${topicRef} in one clear sentence.`,
      "Add the standard definition or formula if the question expects it.",
    ];
  }

  if (marks <= 5) {
    return [
      `Opening (1 mark): direct answer${topicRef}.`,
      `Body (${Math.max(1, marks - 2)} marks): ${marks <= 3 ? "two labelled points" : "3–4 short points with headings"}.`,
      "Closing (1 mark): one-line summary or tiny example.",
    ];
  }

  if (marks <= 10) {
    return [
      `Intro (~${Math.max(1, Math.round(marks * 0.15))} marks): define the concept${topicRef}.`,
      `Main section (~${Math.max(2, Math.round(marks * 0.55))} marks): steps, diagram labels, or derivation as a ${typeLabel || "theory"} answer.`,
      `Examples / edge cases (~${Math.max(1, Math.round(marks * 0.2))} marks): one worked mini-example.`,
      `Conclusion (~${Math.max(1, Math.round(marks * 0.1))} marks): wrap up in 2 lines.`,
    ];
  }

  return [
    `Part A (~${Math.round(marks * 0.25)} marks): theory + labelled diagram if applicable.`,
    `Part B (~${Math.round(marks * 0.45)} marks): detailed steps / derivation / problem solution.`,
    `Part C (~${Math.round(marks * 0.2)} marks): numerical or case-style application.`,
    `Part D (~${Math.max(1, Math.round(marks * 0.1))} marks): conclusion + one examiner-friendly remark.`,
  ];
}

/**
 * Concise study answer bullets — prefers DB solution, then AI tier reason, then marks-based structure.
 */
export function buildStudyAnswerGuide({ question, aiReason, solutionText }) {
  const trimmedSolution = solutionText?.trim();
  if (trimmedSolution) {
    const fromSolution = splitToBullets(trimmedSolution);
    if (fromSolution.length >= 2) return fromSolution.slice(0, 8);
    if (fromSolution.length === 1 && fromSolution[0].length > 40) {
      return splitToBullets(fromSolution[0]).slice(0, 8);
    }
  }

  const marks = Number(question?.marks) || 0;
  const topic = question?.topic_name?.trim() || "";
  const typeLabel = formatQuestionType(question?.question_type) || "theory";
  const structure = marksStructureGuide(marks, typeLabel, topic);

  if (aiReason?.trim()) {
    return [aiReason.trim(), ...structure].slice(0, 6);
  }

  return structure;
}

