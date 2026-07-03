export function normalizeBookmarkQuestion(question) {
  if (!question) return null;
  return {
    ...question,
    topic_name: question.topic?.name ?? "",
    subject_id: question.topic?.subject?.id,
  };
}
