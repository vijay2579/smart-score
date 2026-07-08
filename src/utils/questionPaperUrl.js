import { supabase } from "./supabase";

/** Build a browser-safe public URL for a past-paper PDF in Storage. */
export function resolveQuestionPaperPdfUrl(paper) {
  if (!paper) return null;

  const storagePath = typeof paper.storage_path === "string" ? paper.storage_path.trim() : "";
  if (storagePath) {
    const { data } = supabase.storage.from("question-papers").getPublicUrl(storagePath);
    if (data?.publicUrl) return data.publicUrl;
  }

  const legacyUrl = typeof paper.pdf_url === "string" ? paper.pdf_url.trim() : "";
  return legacyUrl || null;
}

export function questionPaperHasPdf(paper) {
  return Boolean(resolveQuestionPaperPdfUrl(paper));
}
