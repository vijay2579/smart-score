import { supabase } from "./supabase";
import { normalizeSyllabusQuestion } from "../store/contentApi/normalizers";

export { groupQuestionsByModule, splitModelPapers, unitLabel } from "./reportModules";

/** Owner: create (or re-use) a public share token for a saved report. */
export async function createReportShareLink(reportId) {
  const { data, error } = await supabase.rpc("create_syllabus_search_share", {
    p_report_id: reportId,
  });
  if (error) throw error;
  if (!data) throw new Error("Could not create a share link for this report.");
  return data;
}

/** Owner: turn the existing share link off. */
export async function revokeReportShareLink(reportId) {
  const { data, error } = await supabase.rpc("revoke_syllabus_search_share", {
    p_report_id: reportId,
  });
  if (error) throw error;
  return Boolean(data);
}

/**
 * Public: read a shared report by token.
 * Signed out -> preview (2 questions per module) with locked = true.
 * Signed in -> the full question set.
 */
export async function fetchSharedReport(token) {
  const { data, error } = await supabase.rpc("get_shared_syllabus_report", {
    p_token: token,
  });
  if (error) throw error;
  if (!data) return null;

  return {
    reportId: data.report_id,
    subjectId: data.subject_id,
    subjectName: data.subject_name,
    headline: data.headline || null,
    questionCount: Number(data.question_count) || 0,
    createdAt: data.created_at,
    expiresAt: data.expires_at,
    locked: Boolean(data.locked),
    questions: (Array.isArray(data.questions) ? data.questions : []).map((q) => ({
      ...normalizeSyllabusQuestion(q),
      unit: Number(q.unit) || 0,
    })),
  };
}

export function reportSharePath(token) {
  return `/share/${token}`;
}

/**
 * Link people share. Points at the share-preview edge function, which serves
 * per-report Open Graph tags (WhatsApp/Telegram previews don't run JS) and then
 * forwards visitors to the in-app /share/:token page.
 * Set VITE_SHARE_PREVIEW_URL to switch it off (returns the plain app link).
 */
export function reportShareUrl(token) {
  const appLink = `${window.location.origin}${reportSharePath(token)}`;
  const base =
    import.meta.env.VITE_SHARE_PREVIEW_URL ??
    `${import.meta.env.VITE_SUPABASE_URL || "https://oxzejyvnegziudlolxow.supabase.co"}/functions/v1/share-preview`;
  if (!base) return appLink;
  return `${String(base).replace(/\/+$/, "")}?t=${encodeURIComponent(token)}`;
}
