export function rankTopics(questions) {
  const topics = new Map();
  for (const question of questions) {
    const entry = topics.get(question.topic_id) ?? {
      id: question.topic_id, name: question.topic_name ?? "", unit_number: question.unit_number ?? null,
      questionCount: 0, totalAppearances: 0,
    };
    entry.questionCount++;
    entry.totalAppearances += Number(question.occurrence_count) || 0;
    topics.set(question.topic_id, entry);
  }
  return [...topics.values()].sort((a, b) => b.totalAppearances - a.totalAppearances);
}

export function rankKeywords(questions) {
  const keywords = new Map();
  for (const question of questions) {
    for (const raw of question.keywords ?? []) {
      const keyword = String(raw).trim();
      if (!keyword) continue;
      const key = keyword.toLowerCase();
      const entry = keywords.get(key) ?? { keyword, questionCount: 0, totalAppearances: 0 };
      entry.questionCount++;
      entry.totalAppearances += Number(question.occurrence_count) || 0;
      keywords.set(key, entry);
    }
  }
  return [...keywords.values()].sort((a, b) => b.totalAppearances - a.totalAppearances).slice(0, 40);
}

export function groupModuleQuestions(questions, perModule = 8) {
  const cap = Math.min(8, Math.max(1, Number(perModule) || 8));
  const modules = new Map();
  const ranked = [...questions].filter((q) => Number(q.occurrence_count) > 0)
    .sort((a, b) => b.occurrence_count - a.occurrence_count || Number(b.marks ?? 0) - Number(a.marks ?? 0));
  let total = 0;
  for (const question of ranked) {
    if (total >= 40) break;
    const unit = Number(question.unit_number) || 0;
    const bucket = modules.get(unit) ?? [];
    if (bucket.length >= cap) continue;
    bucket.push(question);
    modules.set(unit, bucket);
    total++;
  }
  return [...modules.entries()].sort(([a], [b]) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0) || a - b)
    .map(([unit, questions]) => ({ unit, questions }));
}
