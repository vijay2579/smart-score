export function aggregateSemesterStats(subjects, questionsBySubject) {
  const bySemester = new Map();

  for (const subject of subjects ?? []) {
    for (const alias of subject.subject_alias ?? []) {
      const semester = alias.semester;
      if (typeof semester !== "number") continue;

      const entry = bySemester.get(semester) ?? {
        semester,
        paperCount: 0,
        questionCount: 0,
        subjectCount: 0,
        subjectIds: new Set(),
      };

      entry.paperCount += (alias.question_paper ?? []).filter(
        (paper) => paper.processing_status === "completed",
      ).length;
      entry.subjectIds.add(subject.id);
      bySemester.set(semester, entry);
    }
  }

  for (const entry of bySemester.values()) {
    entry.questionCount = [...entry.subjectIds].reduce(
      (sum, subjectId) => sum + (questionsBySubject.get(subjectId) ?? 0),
      0,
    );
    entry.subjectCount = entry.subjectIds.size;
    delete entry.subjectIds;
  }

  return [...bySemester.values()].sort((a, b) => a.semester - b.semester);
}

export function buildDashboardTotals(subjects, semesterStats, questionsBySubject) {
  const totalQuestions = [...questionsBySubject.values()].reduce((sum, count) => sum + count, 0);

  return {
    papers: semesterStats.reduce((sum, row) => sum + row.paperCount, 0),
    questions: totalQuestions,
    subjects: (subjects ?? []).length,
    semesters: semesterStats.length,
  };
}
