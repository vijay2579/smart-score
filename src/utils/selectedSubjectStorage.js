const STORAGE_PREFIX = "smart-score-selected-subject-v1";
const GUEST_STORAGE_KEY = `${STORAGE_PREFIX}-guest`;
const ACCOUNT_LATEST_SUFFIX = "-latest";

function storageKey(userId, branchId) {
  return `${STORAGE_PREFIX}-${userId}-${branchId}`;
}

function latestStorageKey(userId) {
  return `${STORAGE_PREFIX}-${userId}${ACCOUNT_LATEST_SUFFIX}`;
}

function normalizeId(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim();
  return normalized || null;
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

function normalizeSelection(parsed) {
  const semester = normalizeSemester(parsed?.semester);
  const subject = normalizeSubject(parsed?.subject);
  if (subject && semester != null && subject.semester != null && subject.semester !== semester) {
    subject.semester = semester;
  }

  const selection = {
    branchId: normalizeId(parsed?.branchId),
    programId: normalizeId(parsed?.programId),
    universityId: normalizeId(parsed?.universityId),
    semester,
    subject,
  };

  if (!selection.branchId && !selection.programId && !selection.universityId && !subject && semester == null) {
    return null;
  }
  return selection;
}

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeSelection(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function write(key, selection) {
  try {
    const normalized = normalizeSelection(selection);
    if (!normalized) {
      localStorage.removeItem(key);
      return null;
    }
    localStorage.setItem(key, JSON.stringify(normalized));
    return normalized;
  } catch {
    // Ignore storage failures (private browsing, quota, or disabled storage).
    return null;
  }
}

/** Authenticated state remains isolated by the account and selected branch. */
export function loadSelectedSubject(userId, branchId) {
  if (!userId || !branchId) return null;
  return read(storageKey(userId, branchId));
}

/** Return the last non-empty academic selection for this account only. */
export function loadLatestSelectedSubject(userId) {
  if (!userId) return null;
  return read(latestStorageKey(userId));
}

export function saveSelectedSubject(userId, branchId, selection) {
  if (!userId || !branchId) return;
  const normalized = write(storageKey(userId, branchId), {
    ...selection,
    branchId,
  });
  if (normalized) write(latestStorageKey(userId), normalized);
}

export function clearSelectedSubject(userId, branchId) {
  if (!userId || !branchId) return;
  try {
    localStorage.removeItem(storageKey(userId, branchId));
  } catch {
    // Ignore storage failures.
  }
}

/** Guest state uses one local-only record and is never used to hydrate an account. */
export function loadGuestSelectedSubject() {
  return read(GUEST_STORAGE_KEY);
}

export function saveGuestSelectedSubject(selection) {
  write(GUEST_STORAGE_KEY, selection);
}

export function clearGuestSelectedSubject() {
  try {
    localStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export const GUEST_SELECTION_STORAGE_KEY = GUEST_STORAGE_KEY;
