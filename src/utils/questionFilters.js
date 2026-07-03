export function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

export function uniqueSorted(values) {
  return Array.from(new Set(values.filter((v) => v !== null && v !== undefined))).sort((a, b) =>
    typeof a === "number" ? a - b : String(a).localeCompare(String(b)),
  );
}

// A question matches once it satisfies every *non-empty* filter array
// passed in — an empty array for a category means "don't filter on
// this category", which is how each dropdown's own option list is
// computed against every filter *except* itself (faceted filtering).
export function questionMatches(question, { marks, topics, types, appearances }) {
  if (marks.length > 0 && !marks.includes(question.marks)) return false;
  if (topics.length > 0 && !topics.includes(question.topic_name)) return false;
  if (types.length > 0 && !types.includes(question.question_type)) return false;
  if (appearances.length > 0 && !appearances.includes(question.occurrence_count)) return false;
  return true;
}

export function buildFilterChips({ selectedMarks, selectedTopics, selectedTypes, selectedAppearances, setSelectedMarks, setSelectedTopics, setSelectedTypes, setSelectedAppearances }) {
  return [
    ...selectedMarks.map((value) => ({
      key: `marks-${value}`,
      label: `${value} marks`,
      onRemove: () => setSelectedMarks((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedTopics.map((value) => ({
      key: `topic-${value}`,
      label: value,
      onRemove: () => setSelectedTopics((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedTypes.map((value) => ({
      key: `type-${value}`,
      label: capitalize(value),
      onRemove: () => setSelectedTypes((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedAppearances.map((value) => ({
      key: `appearance-${value}`,
      label: `Appeared ${value}×`,
      onRemove: () => setSelectedAppearances((prev) => prev.filter((v) => v !== value)),
    })),
  ];
}
