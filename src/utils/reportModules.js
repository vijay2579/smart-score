// Pure module-wise grouping / model-paper splitting for predicted questions.

const OTHER_UNIT_LABEL = "Other topics";

export const unitLabel = (unit) => (unit ? `Module ${unit}` : OTHER_UNIT_LABEL);

/**
 * Module-wise groups in question order. Each item gets `moduleIndex`
 * (its position in the paper: 0..n) so model papers stay balanced even
 * when "Other topics" questions are present.
 */
export function groupQuestionsByModule(questions = []) {
  const map = new Map();
  for (const q of questions) {
    const unit = Number(q.unit) || 0;
    if (!map.has(unit)) map.set(unit, []);
    map.get(unit).push(q);
  }
  const units = Array.from(map.keys()).sort((a, b) => (a === 0 ? 99 : a) - (b === 0 ? 99 : b));
  let index = 0;
  return units.map((unit) => {
    const items = map.get(unit).map((q) => {
      const item = { ...q, moduleIndex: index, moduleQuestionNumber: (index % 8) + 1 };
      index += 1;
      return item;
    });
    return { unit, label: unitLabel(unit), items };
  });
}

/**
 * Split the 40 questions into two balanced model papers: within every
 * module the questions alternate A / B (so each module has ~4 in each
 * paper and both papers cover all five modules). "Other topics" items
 * continue the alternation by their moduleIndex.
 */
export function splitModelPapers(questions = []) {
  const groups = groupQuestionsByModule(questions);
  const paperA = [];
  const paperB = [];
  for (const group of groups) {
    for (const q of group.items) {
      if (q.moduleIndex % 2 === 0) paperA.push({ ...q, moduleLabel: group.label });
      else paperB.push({ ...q, moduleLabel: group.label });
    }
  }
  return [
    { key: "A", title: "Model Paper A", questions: paperA },
    { key: "B", title: "Model Paper B", questions: paperB },
  ];
}
