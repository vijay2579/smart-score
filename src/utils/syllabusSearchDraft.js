import { isUuid, SYLLABUS_REPORT_LIMITS } from "../lib/syllabusReportAccess.js";

export const SYLLABUS_SEARCH_DRAFT_KEY = "smart-score-syllabus-search-draft-v1";

function boundedText(value) {
  return typeof value === "string" ? value.trim().slice(0, SYLLABUS_REPORT_LIMITS.maxTextLength) : "";
}

function normalizeSubject(subject) {
  if (!subject || typeof subject !== "object" || !isUuid(subject.id)) return null;
  const label = typeof subject.label === "string" ? subject.label.trim().slice(0, 240) : "";
  if (!label) return null;
  return { id: subject.id.trim(), label };
}

export function normalizeSyllabusSearchDraft(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const subject = normalizeSubject(raw.subject);
  const text = boundedText(raw.text);
  if (!subject && !text) return null;
  return {
    text,
    subject,
    branchId: isUuid(raw.branchId) ? raw.branchId.trim() : null,
    programId: isUuid(raw.programId) ? raw.programId.trim() : null,
    universityId: isUuid(raw.universityId) ? raw.universityId.trim() : null,
    semester: Number.isInteger(Number(raw.semester)) && Number(raw.semester) > 0 ? Number(raw.semester) : null,
    resumeSearch: raw.resumeSearch === true,
    returnPath: raw.returnPath === "/search/syllabus" ? raw.returnPath : "/search/syllabus",
  };
}

export function readSyllabusSearchDraft(storage = globalThis.sessionStorage) {
  try {
    const raw = storage?.getItem(SYLLABUS_SEARCH_DRAFT_KEY);
    return raw ? normalizeSyllabusSearchDraft(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveSyllabusSearchDraft(draft, storage = globalThis.sessionStorage) {
  const normalized = normalizeSyllabusSearchDraft(draft);
  if (!normalized) return false;
  try {
    storage?.setItem(SYLLABUS_SEARCH_DRAFT_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function clearSyllabusSearchDraft(storage = globalThis.sessionStorage) {
  try {
    storage?.removeItem(SYLLABUS_SEARCH_DRAFT_KEY);
  } catch {
    // Ignore disabled/private storage.
  }
}
