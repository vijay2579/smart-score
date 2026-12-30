import { supabase } from "./supabase";
import { isValidReportId, isValidShareToken, sanitizeSharedReport } from "./shareValidation";

export { groupQuestionsByModule, splitModelPapers, unitLabel } from "./reportModules";

/** Owner: create (or re-use) a public share token for a saved report. */
export async function createReportShareLink(reportId) {
  if (!isValidReportId(reportId)) throw new Error("This report cannot be shared.");
  const { data, error } = await supabase.rpc("create_syllabus_search_share", {
    p_report_id: reportId,
  });
  if (error) throw error;
  if (!isValidShareToken(data)) throw new Error("The share service returned an invalid link.");
  return data.toLowerCase();
}

/** Owner: turn the existing share link off. */
export async function revokeReportShareLink(reportId) {
  if (!isValidReportId(reportId)) throw new Error("This report cannot be updated.");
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
  if (!isValidShareToken(token)) return null;
  const { data, error } = await supabase.rpc("get_shared_syllabus_report", {
    p_token: token.toLowerCase(),
  });
  if (error) throw error;
  if (!data) return null;
  return sanitizeSharedReport(data);
}

export function reportSharePath(token) {
  if (!isValidShareToken(token)) throw new Error("Invalid share link.");
  return `/share/${token.toLowerCase()}`;
}

/**
 * Link people share: the clean app link. Previews come from the Open Graph tags
 * in index.html (site-wide card). VITE_SHARE_PREVIEW_URL (optional) points it at
 * the share-preview function for per-subject previews when a proper HTML host exists.
 */
export function reportShareUrl(token) {
  const appOrigin = new URL(window.location.origin);
  const localHttp = appOrigin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(appOrigin.hostname);
  if ((appOrigin.protocol !== "https:" && !localHttp) || appOrigin.username || appOrigin.password) {
    throw new Error("Sharing is unavailable on this app URL.");
  }
  const appLink = new URL(reportSharePath(token), appOrigin).href;
  const base = String(import.meta.env.VITE_SHARE_PREVIEW_URL || "").trim();
  if (!base) return appLink;

  let previewUrl;
  try {
    previewUrl = new URL(base);
  } catch {
    throw new Error("The share preview URL is invalid.");
  }
  const previewLocalHttp = previewUrl.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(previewUrl.hostname);
  if (
    (previewUrl.protocol !== "https:" && !previewLocalHttp) ||
    previewUrl.username || previewUrl.password || previewUrl.search || previewUrl.hash
  ) throw new Error("The share preview URL is not a safe HTTPS endpoint.");
  previewUrl.searchParams.set("t", token.toLowerCase());
  return previewUrl.href;
}
