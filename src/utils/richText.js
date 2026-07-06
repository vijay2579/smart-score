/** Strip tags for empty checks and plain-text fallbacks. */
export function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when HTML has visible text or embedded answer images. */
export function richTextHasContent(html) {
  if (!html) return false;
  const str = String(html);
  if (/<img[\s/>]/i.test(str)) return true;
  if (/<figure[\s/>]/i.test(str)) return true;
  return stripHtml(str).length > 0;
}
