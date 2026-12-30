const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHARE_TOKEN_PATTERN = /^[0-9a-f]{32}$/i;
const MAX_SHARED_QUESTIONS = 40;
const MAX_QUESTION_TEXT_LENGTH = 4096;

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function boundedText(value, maxLength, required = false) {
  if (value == null && !required) return "";
  if (typeof value !== "string") return null;
  let normalized = "";
  for (const character of value) {
    const code = character.charCodeAt(0);
    normalized += code < 32 || code === 127 ? " " : character;
  }
  const text = normalized.replace(/\s+/g, " ").trim();
  if ((!text && required) || text.length > maxLength) return null;
  return text;
}

function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

function boundedInteger(value, min, max) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export function isValidShareToken(value) {
  return typeof value === "string" && SHARE_TOKEN_PATTERN.test(value);
}

export function isValidReportId(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/**
 * Accept only the fields needed by the in-app preview. In particular, answers,
 * paper/PDF URLs, file paths, and arbitrary RPC fields are never forwarded.
 */
export function sanitizeSharedReport(value) {
  if (!isRecord(value)) return null;

  const reportId = value.report_id;
  const subjectId = value.subject_id;
  const subjectName = boundedText(value.subject_name, 160, true);
  const headline = value.headline == null ? null : boundedText(value.headline, 240);
  const questionCount = boundedInteger(value.question_count, 1, MAX_SHARED_QUESTIONS);
  const createdAt = validTimestamp(value.created_at);
  const expiresAt = validTimestamp(value.expires_at);
  const shareExpiresAt = value.share_expires_at == null ? null : validTimestamp(value.share_expires_at);
  if (
    !isValidReportId(reportId) ||
    !isValidReportId(subjectId) ||
    subjectName == null ||
    headline === null && value.headline != null ||
    questionCount == null ||
    !createdAt ||
    !expiresAt ||
    !Object.hasOwn(value, "share_expires_at") ||
    (value.share_expires_at != null && !shareExpiresAt) ||
    (shareExpiresAt != null && Date.parse(shareExpiresAt) <= Date.now()) ||
    typeof value.locked !== "boolean" ||
    !Array.isArray(value.questions) ||
    value.questions.length === 0 ||
    value.questions.length > questionCount ||
    value.questions.length > MAX_SHARED_QUESTIONS
  ) return null;

  const questions = [];
  for (const item of value.questions) {
    if (!isRecord(item) || !isValidReportId(item.id)) return null;
    const questionText = boundedText(item.question_text, MAX_QUESTION_TEXT_LENGTH, true);
    const topicName = boundedText(item.topic_name, 160);
    const unit = boundedInteger(item.unit, 0, 8);
    const marks = item.marks == null ? null : boundedInteger(item.marks, 0, 100);
    if (questionText == null || topicName == null || unit == null || (item.marks != null && marks == null)) return null;

    questions.push({
      id: item.id,
      question_text: questionText,
      marks,
      topic_name: topicName,
      unit,
    });
  }

  return {
    reportId,
    subjectId,
    subjectName,
    headline,
    questionCount,
    createdAt,
    expiresAt,
    shareExpiresAt,
    locked: value.locked,
    questions,
  };
}
