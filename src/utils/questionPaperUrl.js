import { supabase } from "./supabase";

/** Build a browser-safe public URL for a past-paper PDF in Storage. */
export function resolveQuestionPaperPdfUrl(paper) {
  if (!paper) return null;

  const storagePath = typeof paper.storage_path === "string" ? paper.storage_path.trim() : "";
  if (storagePath) {
    const { data } = supabase.storage.from("question-papers").getPublicUrl(storagePath);
    if (data?.publicUrl) {
      // Cache-buster: public storage URLs are cached by the browser and
      // Supabase's CDN (default max-age 3600, and the basic CDN does NOT
      // invalidate on delete/overwrite). Without this, deleting a paper
      // and re-uploading a corrected PDF to the same path kept serving
      // the OLD file's bytes in the viewer for up to an hour. The row id
      // changes on every delete+re-upload cycle (updated_at on every
      // reprocess), so keying the URL on it forces a fresh fetch.
      const version = paper.updated_at ?? paper.id;
      if (version) {
        return `${data.publicUrl}?v=${encodeURIComponent(version)}`;
      }
      return data.publicUrl;
    }
  }

  const legacyUrl = typeof paper.pdf_url === "string" ? paper.pdf_url.trim() : "";
  return legacyUrl || null;
}

export function questionPaperHasPdf(paper) {
  return Boolean(resolveQuestionPaperPdfUrl(paper));
}
