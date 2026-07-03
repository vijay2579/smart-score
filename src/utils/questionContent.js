// Most questions are still plain strings, but the extraction pipeline
// can now hand back a structured, multi-part question instead — e.g.
// a shared schema/context block followed by an instruction and a
// lettered list of sub-questions (each with its own mark weight).
// Supabase decodes `jsonb` columns into plain objects automatically,
// but the same shape can also arrive JSON-encoded inside a text
// column, so this parses either form and falls back to `null` (i.e.
// "just render it as plain text") for anything that isn't one.
function looksLikeStructuredQuestion(value) {
  return Boolean(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      (Array.isArray(value.sub_parts) || typeof value.stem === "string" || typeof value.instruction === "string"),
  );
}

export function parseQuestionContent(raw) {
  if (looksLikeStructuredQuestion(raw)) return raw;

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return looksLikeStructuredQuestion(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  return null;
}
