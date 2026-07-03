// A paper's `question_number` is stored as text (e.g. "1", "1a", "10a"),
// which sorts *lexically* wrong when ordered straight off the
// database — "10a" comes before "1a"/"1b" alphabetically even though
// it should come tenth. This parses each number into its numeric base
// (1, 1, 10, ...) and letter sub-part ("", "a", "a", ...), so groups
// can be built and sorted correctly regardless of how the raw text
// happens to compare.
function parseQuestionNumber(raw, fallbackIndex) {
  const str = String(raw ?? "").trim();
  // Tolerates the handful of ways this gets extracted/typed in practice:
  // "1", "1.", "1a", "1 a", "1.a", "1(a)", "1 (a)", "Q1", "Q1a", "q1 a)" ...
  const match = str.match(/^q?\s*(\d+)\s*[.):]?\s*\(?\s*([a-z]*)\)?\.?\s*$/i);
  if (match) {
    return { base: parseInt(match[1], 10), label: match[2].toLowerCase() };
  }
  // Anything that doesn't parse (blank/unexpected format) is kept out
  // of the way at the end, in whatever order it was originally
  // returned, rather than mixed in with the properly-numbered groups.
  return { base: Number.MAX_SAFE_INTEGER - 1000 + fallbackIndex, label: "" };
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

  appearances.forEach((appearance, index) => {
    const { base, label } = parseQuestionNumber(appearance.question_number, index);
    let group = groupByBase.get(base);
    if (!group) {
      group = { base, items: [] };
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
          return { appearance: item.appearance, rank: `${group.base}`, hideDivider: false };
        }

        return {
          appearance: item.appearance,
          groupLabel: itemIndex === 0 ? `${group.base}.` : "",
          subLabel: `${item.label || itemIndex + 1})`,
          hideDivider: !isLast,
        };
      }),
    };
  });
}
