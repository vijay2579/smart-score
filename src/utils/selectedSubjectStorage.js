const STORAGE_PREFIX = "smart-score-selected-subject-v1";

function storageKey(userId, branchId) {
  return `${STORAGE_PREFIX}-${userId}-${branchId}`;
}

function normalizeSemester(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeSubject(subject) {
  if (!subject?.id) return null;
  const semester = normalizeSemester(subject.semester);
  return {
    id: subject.id,
    canonical_name: subject.canonical_name ?? null,
    full_name: subject.full_name ?? null,
    branch_id: subject.branch_id ?? null,
    semester,
  };
}

export function loadSelectedSubject(userId, branchId) {
  if (!userId || !branchId) return null;

  try {
    const raw = localStorage.getItem(storageKey(userId, branchId));
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const semester = normalizeSemester(parsed?.semester);
    const subject = normalizeSubject(parsed?.subject);

    if (subject && semester != null && subject.semester != null && subject.semester !== semester) {
      subject.semester = semester;
    }

    if (!subject && semester == null) return null;
    return { semester, subject };
  } catch {
    return null;
  }
}

export function saveSelectedSubject(userId, branchId, { semester, subject }) {
  if (!userId || !branchId) return;

  const normalizedSemester = normalizeSemester(semester);
  const normalizedSubject = normalizeSubject(subject);

  try {
    if (!normalizedSubject && normalizedSemester == null) {
      localStorage.removeItem(storageKey(userId, branchId));
      return;
    }

    localStorage.setItem(
      storageKey(userId, branchId),
      JSON.stringify({
        semester: normalizedSemester,
        subject: normalizedSubject,
      }),
    );
  } catch {
    // ignore storage failures
  }
}

export function clearSelectedSubject(userId, branchId) {
  if (!userId || !branchId) return;
  try {
    localStorage.removeItem(storageKey(userId, branchId));
  } catch {
    // ignore storage failures
  }
}
