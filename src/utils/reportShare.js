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
    shareExpiresAt: data.share_expires_at || null,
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
 * Link people share: the clean app link. Previews come from the Open Graph tags
 * in index.html (site-wide card). VITE_SHARE_PREVIEW_URL (optional) points it at
 * the share-preview function for per-subject previews when a proper HTML host exists.
 */
export function reportShareUrl(token) {
  const appLink = `${window.location.origin}${reportSharePath(token)}`;
  const base = import.meta.env.VITE_SHARE_PREVIEW_URL;
  if (!base) return appLink;
  return `${String(base).replace(/\/+$/, "")}?t=${encodeURIComponent(token)}`;
}
