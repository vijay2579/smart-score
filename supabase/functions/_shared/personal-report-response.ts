type ReportAccessClient = {
  rpc: (
    name: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: unknown }>;
};

type JsonRecord = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function unavailable(): never {
  const error = new Error(
    "Your report was saved, but its authorized view could not be loaded. Open it from Predicted Questions Reports; do not generate it again.",
  ) as Error & { status: number };
  error.status = 503;
  throw error;
}

/** Read through the verified caller's client, NOT the service-role client.
 * The database derives ownership and payment access on every call. There is
 * deliberately no fallback to the in-memory generated questions or analytics.
 */
export async function readGeneratedReportProjection(
  userClient: ReportAccessClient,
  reportId: string | null,
) {
  if (!reportId || !UUID.test(reportId)) unavailable();
  const { data, error } = await userClient.rpc("get_my_syllabus_search_report", {
    p_report_id: reportId,
  });
  if (error || !data || typeof data !== "object" || Array.isArray(data)) unavailable();
  const row = data as JsonRecord;
  const fullAccess = row.full_access;
  const locked = row.preview_locked;
  const total = row.total_questions;
  const returned = row.returned_questions;
  const questions = row.questions;
  if (
    row.id !== reportId ||
    typeof fullAccess !== "boolean" ||
    typeof locked !== "boolean" ||
    typeof row.payments_enabled !== "boolean" ||
    typeof row.subscription_required !== "boolean" ||
    row.preview_limit !== 6 || row.max_questions !== 40 ||
    typeof total !== "number" || !Number.isInteger(total) || total < 0 || total > 40 ||
    typeof returned !== "number" || !Number.isInteger(returned) ||
    !Array.isArray(questions) || returned !== questions.length || returned > total ||
    returned > (fullAccess ? 40 : 6) ||
    locked !== (!fullAccess && total > 6) ||
    (!fullAccess && row.ai_report != null) ||
    (row.ai_report != null && (typeof row.ai_report !== "object" || Array.isArray(row.ai_report)))
  ) unavailable();
  const ids = new Set<string>();
  for (const value of questions) {
    if (!value || typeof value !== "object" || Array.isArray(value)) unavailable();
    const question = value as JsonRecord;
    if (typeof question.id !== "string" || !question.id || ids.has(question.id) ||
      typeof question.question_text !== "string" || !question.question_text.trim()) unavailable();
    ids.add(question.id);
  }
  return {
    questions,
    aiReport: fullAccess ? row.ai_report ?? null : null,
    previewLocked: locked,
    totalQuestions: total,
    returnedQuestions: returned,
    previewLimit: 6,
    maxQuestions: 40,
    paymentsEnabled: row.payments_enabled,
    fullAccess,
    subscriptionRequired: row.subscription_required,
  };
}
