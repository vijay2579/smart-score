export const SYLLABUS_REPORT_LIMITS = Object.freeze({
  previewLimit: 6,
  maxQuestions: 40,
  maxTextLength: 8_000,
});

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

function finiteInteger(value, minimum = 0) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isInteger(number) && number >= minimum ? number : null;
}

function boundedString(value, maximum) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= maximum ? text : null;
}

export function normalizeSyllabusReportSettings(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.signinRequired !== "boolean") return null;

  const previewLimit = finiteInteger(raw.previewLimit, 1);
  const maxQuestions = finiteInteger(raw.maxQuestions, 1);
  if (
    previewLimit == null ||
    maxQuestions == null ||
    previewLimit > SYLLABUS_REPORT_LIMITS.previewLimit ||
    maxQuestions > SYLLABUS_REPORT_LIMITS.maxQuestions ||
    previewLimit > maxQuestions
  ) {
    return null;
  }

  return {
    signinRequired: raw.signinRequired,
    previewLimit,
    maxQuestions,
    updatedAt: raw.updatedAt == null ? null : boundedString(raw.updatedAt, 80),
  };
}

const SAFE_QUESTION_TEXT_KEYS = ["question_text", "text", "stem"];

function normalizeQuestionRow(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || !isUuid(raw.id)) return null;
  const questionText = SAFE_QUESTION_TEXT_KEYS.map((key) => raw[key]).find(
    (value) => typeof value === "string" && value.trim(),
  );
  if (!questionText || questionText.trim().length > 4_000) return null;

  const normalized = {
    id: raw.id.trim(),
    question_text: questionText.trim(),
    topic_name: typeof raw.topic_name === "string" ? raw.topic_name.trim().slice(0, 240) : "",
    unit_number: finiteInteger(raw.unit_number, 0) ?? 0,
  };

  for (const key of ["marks", "occurrence_count"]) {
    if (raw[key] != null) {
      const value = finiteInteger(raw[key], 0);
      if (value == null) return null;
      normalized[key] = value;
    }
  }

  for (const key of ["question_type", "difficulty"]) {
    if (raw[key] != null) {
      if (typeof raw[key] !== "string" || raw[key].length > 80) return null;
      normalized[key] = raw[key];
    }
  }

  return normalized;
}

export function normalizeSyllabusSearchResponse(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const questions = Array.isArray(raw.questions) ? raw.questions.map(normalizeQuestionRow) : null;
  if (!questions || questions.some((question) => !question)) return null;

  const totalQuestions = finiteInteger(raw.totalQuestions, 0);
  const returnedQuestions = finiteInteger(raw.returnedQuestions, 0);
  const previewLimit = finiteInteger(raw.previewLimit, 1);
  const maxQuestions = finiteInteger(raw.maxQuestions, 1);
  if (
    totalQuestions == null ||
    returnedQuestions == null ||
    previewLimit == null ||
    maxQuestions == null ||
    returnedQuestions !== questions.length ||
    totalQuestions < returnedQuestions ||
    totalQuestions > SYLLABUS_REPORT_LIMITS.maxQuestions ||
    returnedQuestions > maxQuestions ||
    previewLimit > maxQuestions ||
    previewLimit > SYLLABUS_REPORT_LIMITS.previewLimit ||
    maxQuestions > SYLLABUS_REPORT_LIMITS.maxQuestions ||
    typeof raw.signinRequired !== "boolean" ||
    typeof raw.previewLocked !== "boolean" ||
    typeof raw.subscriptionRequired !== "boolean" ||
    raw.retrieval?.mode !== "keyword"
  ) {
    return null;
  }

  if (raw.previewLocked && returnedQuestions > previewLimit) return null;
  if (!raw.previewLocked && returnedQuestions > maxQuestions) return null;

  return {
    questions,
    totalQuestions,
    returnedQuestions,
    previewLimit,
    maxQuestions,
    signinRequired: raw.signinRequired,
    previewLocked: raw.previewLocked,
    subscriptionRequired: raw.subscriptionRequired,
    retrieval: { mode: "keyword" },
    message: typeof raw.message === "string" ? raw.message.slice(0, 500) : null,
  };
}

export function validateSyllabusSearchInput({ subjectId, text } = {}) {
  if (!isUuid(subjectId)) return { ok: false, message: "Choose a valid subject before searching." };
  if (typeof text !== "string") return { ok: false, message: "Paste syllabus content before searching." };
  const normalizedText = text.trim();
  if (!normalizedText) return { ok: false, message: "Paste syllabus content before searching." };
  if (normalizedText.length > SYLLABUS_REPORT_LIMITS.maxTextLength) {
    return { ok: false, message: "Syllabus content must be 8,000 characters or fewer." };
  }
  return { ok: true, value: { subjectId: subjectId.trim(), text: normalizedText } };
}
