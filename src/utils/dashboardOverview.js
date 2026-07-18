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

export const DASHBOARD_CHART_COLORS = {
  papers: "#2563eb",
  papersHighlight: "#1d4ed8",
  papersMuted: "#93c5fd",
  questions: "#7c3aed",
  questionsHighlight: "#6d28d9",
  questionsMuted: "#c4b5fd",
  subjects: "#059669",
  subjectsHighlight: "#047857",
  subjectsMuted: "#6ee7b7",
  pie: ["#2563eb", "#6366f1", "#7c3aed", "#a855f7", "#d97706", "#059669", "#0891b2", "#db2777"],
};

export function formatSemesterChartLabel(semester) {
  return `Sem\u00A0${semester}`;
}

export function buildSemesterVolumeChartData(semesterStats = []) {
  return semesterStats.map((row) => ({
    semester: row.semester,
    label: formatSemesterChartLabel(row.semester),
    papers: row.paperCount,
    questions: row.questionCount,
    subjects: row.subjectCount,
  }));
}

export function buildQuestionShareChartData(semesterStats = []) {
  const total = semesterStats.reduce((sum, row) => sum + row.questionCount, 0);
  if (total === 0) return [];

  return semesterStats
    .filter((row) => row.questionCount > 0)
    .map((row) => ({
      semester: row.semester,
      name: formatSemesterChartLabel(row.semester),
      value: row.questionCount,
      share: Math.round((row.questionCount / total) * 100),
    }));
}

export function normalizeDashboardSemester(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}
