function normalizeBox2d(raw) {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map(Number);
  if (nums.some((value) => !Number.isFinite(value))) return null;
  return nums.map((value) => Math.max(0, Math.min(1000, value)));
}

/** Widen a normalized crop box so figures/tables aren't clipped too tightly. */
export function expandBox2d(box2d, paddingRatio = 0.14) {
  const normalized = normalizeBox2d(box2d);
  if (!normalized) return null;

  const [ymin, xmin, ymax, xmax] = normalized;
  const height = Math.max(ymax - ymin, 48);
  const width = Math.max(xmax - xmin, 48);
  const padY = Math.max(height * paddingRatio, 28);
  const padX = Math.max(width * paddingRatio, 28);

  return [
    Math.max(0, Math.round(ymin - padY)),
    Math.max(0, Math.round(xmin - padX)),
    Math.min(1000, Math.round(ymax + padY)),
    Math.min(1000, Math.round(xmax + padX)),
  ];
}

function normalizeVisualEntry(raw) {
  if (!raw || typeof raw !== "object") return null;

  const page = Number(raw.page);
  const box2d = normalizeBox2d(raw.box_2d);
  if (!Number.isFinite(page) || page <= 0 || !box2d) return null;

  return {
    page,
    box_2d: box2d,
    type: typeof raw.type === "string" ? raw.type : "other",
    description: typeof raw.description === "string" ? raw.description : null,
  };
}

function visualKey(visual) {
  return `${visual.page}|${visual.box_2d.join(",")}|${visual.type ?? ""}`;
}

function boxOverlapRatio(a, b) {
  const [aymin, axmin, aymax, axmax] = a;
  const [bymin, bxmin, bymax, bxmax] = b;
  const ixmin = Math.max(axmin, bxmin);
  const iymin = Math.max(aymin, bymin);
  const ixmax = Math.min(axmax, bxmax);
  const iymax = Math.min(aymax, bymax);
  if (ixmax <= ixmin || iymax <= iymin) return 0;

  const intersection = (ixmax - ixmin) * (iymax - iymin);
  const areaA = Math.max(1, (axmax - axmin) * (aymax - aymin));
  const areaB = Math.max(1, (bxmax - bxmin) * (bymax - bymin));
  return intersection / Math.min(areaA, areaB);
}

const VISUAL_TYPE_PRIORITY = {
  diagram: 5,
  table: 4,
  handwritten: 4,
  graph: 4,
  chart: 4,
  other: 2,
  question_block: 1,
};

function dedupePdfVisuals(visuals) {
  const sorted = [...visuals].sort(
    (a, b) => (VISUAL_TYPE_PRIORITY[b.type] ?? 0) - (VISUAL_TYPE_PRIORITY[a.type] ?? 0),
  );
  const kept = [];

  for (const visual of sorted) {
    const overlapsExisting = kept.some(
      (existing) =>
        existing.page === visual.page &&
        boxOverlapRatio(existing.box_2d, visual.box_2d) >= 0.45,
    );
    if (overlapsExisting) continue;
    kept.push(visual);
  }

  return kept;
}

export function visualTypeLabel(type) {
  switch (type) {
    case "table":
      return "Table";
    case "diagram":
      return "Diagram";
    case "handwritten":
      return "Handwritten figure";
    case "graph":
    case "chart":
      return "Chart";
    case "question_block":
      return "Full question";
    default:
      return "Figure";
  }
}

function questionHasReadableText(structured) {
  if (!structured || typeof structured !== "object") return false;

  const parts = [
    structured.stem,
    structured.context,
    structured.instruction,
    ...(Array.isArray(structured.sub_parts) ? structured.sub_parts.map((sp) => sp?.text) : []),
  ].filter((part) => typeof part === "string" && part.trim());

  return parts.join(" ").replace(/\s+/g, " ").trim().length >= 40;
}

function shouldHideQuestionBlockVisuals(structured) {
  return questionHasReadableText(structured);
}

/** Resolve stored image URLs and/or PDF crop metadata from question content. */
export function getQuestionFigureSources(content) {
  const structured =
    content && typeof content === "object" && !Array.isArray(content) ? content : null;
  const hideQuestionBlocks = shouldHideQuestionBlockVisuals(structured);

  const storedImages = [];
  const seenUrls = new Set();

  if (Array.isArray(structured?.images)) {
    for (const image of structured.images) {
      if (!image || typeof image.url !== "string" || !image.url.trim()) continue;
      if (hideQuestionBlocks && image.type === "question_block") continue;
      const url = image.url.trim();
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      storedImages.push(image);
    }
  }

  // Stored PNGs win — don't also render PDF crops for the same question.
  if (storedImages.length > 0) {
    return { storedImages, pdfVisuals: [] };
  }

  const pdfVisuals = [];
  const seenVisuals = new Set();

  if (Array.isArray(structured?.visuals)) {
    for (const raw of structured.visuals) {
      const visual = normalizeVisualEntry(raw);
      if (!visual) continue;
      if (hideQuestionBlocks && visual.type === "question_block") continue;
      const key = visualKey(visual);
      if (seenVisuals.has(key)) continue;
      seenVisuals.add(key);
      pdfVisuals.push(visual);
    }
  }

  const legacyPage = Number(structured?.figure?.page);
  const legacyBox = normalizeBox2d(structured?.figure?.box_2d);
  if (Number.isFinite(legacyPage) && legacyPage > 0 && legacyBox) {
    const legacy = { page: legacyPage, box_2d: legacyBox, type: "diagram", description: null };
    const key = visualKey(legacy);
    if (!seenVisuals.has(key)) pdfVisuals.push(legacy);
  }

  return { storedImages, pdfVisuals: dedupePdfVisuals(pdfVisuals) };
}

export function questionHasFigure(content) {
  const { storedImages, pdfVisuals } = getQuestionFigureSources(content);
  return storedImages.length > 0 || pdfVisuals.length > 0;
}

export function questionNeedsPdfUrl(content) {
  const { storedImages, pdfVisuals } = getQuestionFigureSources(content);
  return storedImages.length === 0 && pdfVisuals.length > 0;
}
