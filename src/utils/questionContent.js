// Most questions are still plain strings, but the extraction pipeline
// can now hand back a structured, multi-part question instead — e.g.
// a shared schema/context block followed by an instruction and a
// lettered list of sub-questions (each with its own mark weight).
// Supabase decodes `jsonb` columns into plain objects automatically,
// but the same shape can also arrive JSON-encoded inside a text
// column, so this parses either form and falls back to `null` (i.e.
// "just render it as plain text") for anything that isn't one.
function looksLikeStructuredQuestion(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      (Array.isArray(value.sub_parts) ||
        typeof value.stem === "string" ||
        typeof value.instruction === "string" ||
        (Array.isArray(value.tables) && value.tables.length > 0) ||
        (Array.isArray(value.images) && value.images.length > 0) ||
        (Array.isArray(value.visuals) && value.visuals.length > 0) ||
        (value.figure && Array.isArray(value.figure.box_2d))),
  );
}

export function parseQuestionContent(raw) {
  if (looksLikeStructuredQuestion(raw)) return raw;

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return looksLikeStructuredQuestion(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  return null;
}

function truncateText(text, max) {
  if (!text) return "";
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

function capitalizeWord(value) {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function formatQuestionType(type) {
  if (!type) return null;
  return capitalizeWord(String(type).replace(/_/g, " "));
}

/** Readable one-line preview — prefers structured content over raw question_text. */
export function formatQuestionPreview(question, max = 120) {
  if (!question) return "";

  const structured =
    parseQuestionContent(question.content) ?? parseQuestionContent(question.question_text);

  if (structured) {
    const parts = [];
    if (structured.stem) parts.push(structured.stem);
    if (structured.instruction) parts.push(structured.instruction);
    if (structured.sub_parts?.[0]?.text) parts.push(structured.sub_parts[0].text);
    const combined = parts.join(" — ") || structured.context || "";
    if (combined) return truncateText(combined, max);
  }

  const plain = String(question.question_text ?? "").trim();
  if (plain && !plain.startsWith("{")) return truncateText(plain, max);

  if (question.concept) return truncateText(String(question.concept), max);

  const topic = question.topic_name?.trim() || "General";
  const type = formatQuestionType(question.question_type) || "Question";
  const marks = Number(question.marks) || 0;
  return marks ? `${type} · ${topic} (${marks} marks)` : `${type} · ${topic}`;
}

export function isCompoundQuestion(question) {
  const structured =
    parseQuestionContent(question?.content) ?? parseQuestionContent(question?.question_text);
  return Boolean(structured?.sub_parts?.length > 1);
}

/** Map question id → short human label for replacing UUIDs in AI copy. */
export function buildQuestionLabelMap(questions = [], priorityOrder = []) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const labels = new Map();

  priorityOrder.forEach((id, index) => {
    const question = byId.get(id);
    if (!question) return;
    labels.set(id, `Q${index + 1} · ${formatQuestionPreview(question, 52)}`);
  });

  for (const question of questions) {
    if (!labels.has(question.id)) {
      labels.set(question.id, formatQuestionPreview(question, 65));
    }
  }

  return labels;
}

export function replaceQuestionIdsInText(text, labelById) {
  if (!text || !labelById?.size) return text ?? "";
  return String(text).replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi,
    (match) => {
      const label = labelById.get(match) ?? labelById.get(match.toLowerCase());
      return label ? `[${label}]` : match;
    },
  );
}
