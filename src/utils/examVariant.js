// A make-up/supplementary/revaluation exam can legitimately print the
// exact same month/year header as its regular counterpart for the same
// subject — `exam_variant` (see handle-paper-upload) is what actually
// tells the two apart, so every place that renders a paper's
// "<session> <year>" label needs to also surface this when it isn't
// the common REGULAR case.
//
// Student-facing UI deliberately collapses every non-regular type
// (MAKEUP, REVALUATION, SUMMER, SUPPLEMENTARY) into one generic
// "Supplementary" label via examVariantLabel() below — students just
// need to know a paper isn't the regular sitting, not the exact
// re-sit bureaucracy behind it. Admin views that need the real
// underlying type (e.g. diagnosing an upload) should use
// examVariantLabelDetailed() instead.
const EXAM_VARIANT_LABELS_DETAILED = {
  MAKEUP: "Make-up",
  SUPPLEMENTARY: "Supplementary",
  REVALUATION: "Revaluation",
  SUMMER: "Summer Semester",
};

export function examVariantLabel(examVariant) {
  if (!examVariant || examVariant === "REGULAR") return "";
  return "Supplementary";
}

export function examVariantLabelDetailed(examVariant) {
  if (!examVariant || examVariant === "REGULAR") return "";
  return EXAM_VARIANT_LABELS_DETAILED[examVariant] ?? examVariant;
}

// Shared "<session> <year>[ · Variant]" formatter used everywhere a
// question_paper row's session/year is shown as text (previous
// appearances, paper picker, paper viewer, admin paper issues).
export function formatPaperLabel(paper) {
  if (!paper) return "";
  const base = [paper.session, paper.year].filter(Boolean).join(" ");
  const variant = examVariantLabel(paper.exam_variant ?? paper.examVariant);
  return variant ? `${base} · ${variant}` : base;
}
