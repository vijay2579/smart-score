const SAFE_AI_REPORT_KEYS = [
  "headline",
  "summary",
  "scoreOutlook",
  "priorityTopics",
  "studyPlan",
  "examTips",
  "gaps",
  "timeCrunchSummary",
  "questionPriorities",
  "studyPlans",
  "examDayStrategy",
  "quickWins",
  "retrieval",
];

const PERSONAL_QUESTION_KEYS = [
  "id",
  "question_text",
  "marks",
  "topic_id",
  "topic_name",
  "occurrence_count",
  "question_type",
  "difficulty",
  "unit_number",
];

function normalizeSafeAiReport(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const normalized = {};
  for (const key of SAFE_AI_REPORT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) normalized[key] = raw[key];
  }
  return Object.keys(normalized).length ? normalized : null;
}

function normalizePersonalQuestion(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const normalized = {};
  for (const key of PERSONAL_QUESTION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(raw, key)) normalized[key] = raw[key];
  }
  if (typeof normalized.id !== "string" || !normalized.id.trim()) return null;
  if (typeof normalized.question_text !== "string" || !normalized.question_text.trim()) return null;
  return normalizeSyllabusQuestion(normalized);
}

function numberOr(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function booleanOr(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizePersonalReportAccess(raw) {
  const source = raw?.access && typeof raw.access === "object" ? raw.access : raw;
  return {
    paymentsEnabled: typeof source?.payments_enabled === "boolean" ? source.payments_enabled : null,
    subjectPriced: booleanOr(source?.subject_priced),
    hasSubscription: booleanOr(source?.has_subscription),
    isAdmin: booleanOr(source?.is_admin),
    fullAccess: booleanOr(source?.full_access),
    previewLocked: booleanOr(source?.preview_locked),
    previewLimit: numberOr(source?.preview_limit, 6),
    maxQuestions: numberOr(source?.max_questions, 40),
    totalQuestions: numberOr(source?.total_questions ?? raw?.question_count),
    returnedQuestions: numberOr(source?.returned_questions ?? raw?.questions?.length),
    subscriptionRequired: booleanOr(source?.subscription_required),
  };
}

export function normalizeSyllabusQuestion(q) {
  return {
    ...q,
    marks: q.marks != null ? Number(q.marks) : q.marks,
    occurrence_count:
      q.occurrence_count != null ? Number(q.occurrence_count) : q.occurrence_count,
    topic_name: q.topic_name ?? "",
  };
}

export function normalizeSearchInsightListRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const access = normalizePersonalReportAccess(row);
  const questionCount = Math.max(0, Math.min(40, numberOr(row.question_count, access.totalQuestions)));
  return {
    id: row.id,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    headline: row.headline || null,
    // The list RPC intentionally does not return ai_report or query-bearing
    // analytics. Cards use only server-authorized access/count metadata.
    summary: null,
    scoreOutlook: null,
    questionCount,
    extractedTopics: [],
    extractedKeywords: [],
    priorityTopicLabels: [],
    highPriorityCount: 0,
    expiresAt: row.expires_at,
    keptWhileShared: Boolean(row.kept_while_shared),
    createdAt: row.created_at,
    access,
    previewLocked: access.previewLocked,
    paymentsEnabled: access.paymentsEnabled,
  };
}

export function normalizeSearchInsightRow(row) {
  if (!row) return null;
  const rawQuestions = Array.isArray(row.questions) ? row.questions : [];
  const questions = rawQuestions.map(normalizePersonalQuestion).filter(Boolean);
  const aiReport = normalizeSafeAiReport(row.ai_report ?? row.aiReport);
  const access = normalizePersonalReportAccess({ ...row, questions });
  const questionCount = Math.max(
    0,
    Math.min(40, numberOr(row.total_questions ?? row.question_count, questions.length)),
  );

  return {
    id: row.id,
    subjectId: row.subject_id ?? row.subjectId,
    subjectName: row.subject_name ?? row.subjectName,
    headline: row.headline || aiReport?.headline || null,
    summary: aiReport?.summary || null,
    scoreOutlook: aiReport?.scoreOutlook || null,
    syllabusText: row.syllabus_text ?? row.syllabusText,
    extractedTopics: row.extracted_topics ?? row.extractedTopics ?? [],
    extractedKeywords: row.extracted_keywords ?? row.extractedKeywords ?? [],
    questionCount,
    totalQuestions: questionCount,
    returnedQuestions: questions.length,
    previewLimit: access.previewLimit,
    maxQuestions: access.maxQuestions,
    questions,
    aiReport,
    retrieval: aiReport?.retrieval ?? null,
    expiresAt: row.expires_at ?? row.expiresAt,
    keptWhileShared: Boolean(
      row.kept_while_shared ?? (row.share_token && row.share_expires_at == null),
    ),
    createdAt: row.created_at ?? row.createdAt,
    modelUsed: row.model_used ?? row.modelUsed ?? null,
    access,
    previewLocked: access.previewLocked,
    paymentsEnabled: access.paymentsEnabled,
    subscriptionRequired: access.subscriptionRequired,
  };
}
