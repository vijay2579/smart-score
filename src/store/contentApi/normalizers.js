export function normalizeSyllabusQuestion(q) {
  return {
    ...q,
    marks: q.marks != null ? Number(q.marks) : q.marks,
    occurrence_count:
      q.occurrence_count != null ? Number(q.occurrence_count) : q.occurrence_count,
    topic_name: q.topic_name ?? "",
  };
}

export function normalizeSearchInsightRow(row) {
  if (!row) return null;
  const rawQuestions = Array.isArray(row.questions) ? row.questions : [];
  const aiReport = row.ai_report ?? null;

  return {
    id: row.id,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    headline: row.headline || aiReport?.headline || null,
    summary: aiReport?.summary || null,
    scoreOutlook: aiReport?.scoreOutlook || null,
    syllabusText: row.syllabus_text,
    extractedTopics: row.extracted_topics ?? [],
    extractedKeywords: row.extracted_keywords ?? [],
    questionCount: Number(row.question_count) || rawQuestions.length,
    questions: rawQuestions.map(normalizeSyllabusQuestion),
    aiReport,
    retrieval: aiReport?.retrieval ?? null,
    expiresAt: row.expires_at,
    keptWhileShared: Boolean(row.share_token && row.share_expires_at == null),
    createdAt: row.created_at,
    modelUsed: row.model_used ?? null,
  };
}
