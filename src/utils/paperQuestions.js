// A paper's `question_number` is stored as text (e.g. "1", "1a", "10a"),
// which sorts *lexically* wrong when ordered straight off the
// database — "10a" comes before "1a"/"1b" alphabetically even though
// it should come tenth. This parses each number into its numeric base
// (1, 1, 10, ...) and letter sub-part ("", "a", "a", ...), so groups
// can be built and sorted correctly regardless of how the raw text
// happens to compare.
function parseQuestionNumber(raw, fallbackIndex = 0) {
  const str = String(raw ?? "").trim();
  // Tolerates the handful of ways this gets extracted/typed in practice:
  // "1", "1.", "1a", "1 a", "1.a", "1(a)", "1 (a)", "Q1", "Q1a", "q1 a)" ...
  const match = str.match(/^q?\s*(\d+)\s*[.):]?\s*\(?\s*([a-z]*)\)?\.?\s*$/i);
  if (match) {
    const base = parseInt(match[1], 10);
    return { base, label: match[2].toLowerCase(), display: String(base) };
  }

  // Fallback: grab the first numeric chunk so "Q10", "(10)", "Part 10a" still sort 1…9…10.
  const digitMatch = str.match(/(\d+)/);
  if (digitMatch) {
    const base = parseInt(digitMatch[1], 10);
    const tail = str.slice(digitMatch.index + digitMatch[0].length);
    const letterMatch = tail.match(/^\s*[.):]?\s*([a-z])/i);
    const label = letterMatch ? letterMatch[1].toLowerCase() : "";
    return {
      base,
      label,
      display: label ? `${base}${label}` : String(base),
    };
  }

  // Anything that doesn't parse (blank/unexpected format) is kept out
  // of the way at the end, in whatever order it was originally
  // returned, rather than mixed in with the properly-numbered groups.
  // `base` here is an internal sort-only sentinel (deliberately huge so
  // it always sorts last) and must NEVER be shown to the user — display
  // the original as-extracted text instead (e.g. "9007199254740003" was
  // this sentinel leaking into the UI for a row whose raw question_number
  // didn't match the regex above).
  return {
    base: Number.MAX_SAFE_INTEGER - 1000 + fallbackIndex,
    label: "",
    display: str || "?",
  };
}

/** User-facing paper label, e.g. "1", "1a", "10b" — never "1aa" from double suffixing. */
export function formatQuestionNumberLabel(raw, fallbackIndex = 0) {
  const parsed = parseQuestionNumber(raw, fallbackIndex);
  if (parsed.base >= Number.MAX_SAFE_INTEGER - 2000) {
    return parsed.display;
  }
  return parsed.label ? `${parsed.base}${parsed.label}` : String(parsed.base);
}

// Groups a paper's raw appearance rows into "full questions" — VTU
// (and most university) papers split a full question into lettered
// sub-parts (1a, 1b, ...) that are still just one question number, so
// this collapses those back into a single group with a shared numeric
// base, correctly ordered, and computes how each row should render:
//   - a single-part question just gets `rank` (e.g. "1.", no sub-label
//     column at all — it reads exactly like a plain, unsplit question).
//   - a split question's first row gets `groupLabel` ("1.", hanging in
//     the left gutter) and `subLabel` ("a)"); every later row in that
//     same group gets an *empty* `groupLabel` (reserving the same
//     column width so "a)"/"b)"/"c)" all line up) and its own
//     `subLabel`.
//   - `hideDivider` is true for every row except the last in a group,
//     so the usual row-separator only shows between different
//     questions, never between two sub-parts of the same one.
export function groupPaperQuestions(appearances) {
  const groups = [];
  const groupByBase = new Map();
  const sortedAppearances = [...appearances].sort((a, b) =>
    compareQuestionNumberLabels(a.question_number, b.question_number),
  );

  sortedAppearances.forEach((appearance, index) => {
    const { base, label, display } = parseQuestionNumber(appearance.question_number, index);
    let group = groupByBase.get(base);
    if (!group) {
      group = { base, display, items: [] };
      groupByBase.set(base, group);
      groups.push(group);
    }
    group.items.push({ appearance, label });
  });

  groups.sort((a, b) => a.base - b.base);
  groups.forEach((group) => group.items.sort((a, b) => a.label.localeCompare(b.label)));

  return groups.map((group) => {
    const isSplit = group.items.length > 1 || Boolean(group.items[0]?.label);

    return {
      base: group.base,
      items: group.items.map((item, itemIndex) => {
        const isLast = itemIndex === group.items.length - 1;

        if (!isSplit) {
          return { appearance: item.appearance, rank: group.display, hideDivider: false };
        }

        return {
          appearance: item.appearance,
          groupLabel: itemIndex === 0 ? `${group.display}.` : "",
          subLabel: `${item.label || itemIndex + 1})`,
          hideDivider: !isLast,
        };
      }),
    };
  });
}

/** Map question id → paper label (e.g. "1", "2a") for preview lists. */
export function buildQuestionNumberLookup(appearances = []) {
  const map = new Map();

  appearances.forEach((appearance, index) => {
    const questionId = appearance.question?.id;
    if (!questionId || map.has(String(questionId))) return;

    map.set(String(questionId), formatQuestionNumberLabel(appearance.question_number, index));
  });

  return map;
}

/** Question id → paper label + sort index for ascending preview lists. */
export function buildQuestionPaperOrderMap(appearances = []) {
  const orderByQuestionId = new Map();
  const numberByQuestionId = buildQuestionNumberLookup(appearances);
  const sorted = [...appearances].sort((a, b) =>
    compareQuestionNumberLabels(a.question_number, b.question_number),
  );

  sorted.forEach((appearance, sortOrder) => {
    const questionId = appearance.question?.id;
    if (!questionId) return;

    const key = String(questionId);
    if (orderByQuestionId.has(key)) return;

    const questionNumber =
      numberByQuestionId.get(key)
      ?? (appearance.question_number ? String(appearance.question_number).trim() : null);

    orderByQuestionId.set(key, {
      sortOrder,
      questionNumber: questionNumber || null,
    });
  });

  return orderByQuestionId;
}

export function compareQuestionNumberLabels(left, right, leftIndex = 0, rightIndex = 0) {
  const a = parseQuestionNumber(left, leftIndex);
  const b = parseQuestionNumber(right, rightIndex);

  if (a.base !== b.base) return a.base - b.base;
  return a.label.localeCompare(b.label);
}

/** Stable ascending sort for paper rows/previews (1, 2, … 9, 10 — never 10 before 1). */
export function sortItemsByQuestionNumber(items = [], getLabel = (item) => item?.questionNumber ?? null) {
  return items
    .map((item, index) => ({
      item,
      index,
      label: getLabel(item, index),
      order: item?.sortOrder ?? index,
    }))
    .sort((left, right) => {
      const numberCompare = compareQuestionNumberLabels(
        left.label,
        right.label,
        left.index,
        right.index,
      );
      if (numberCompare !== 0) return numberCompare;
      if (left.order !== right.order) return left.order - right.order;
      return left.index - right.index;
    })
    .map(({ item }) => item);
}
