import { hasLecturerAccount, isActiveLecturer } from "./lecturerAccount";

/** Full browse access via published answers (for unverified lecturers). */
export function lecturerHasFullSubjectAccess({ publishedCount, threshold }) {
  return Number(publishedCount) >= Number(threshold);
}

export function lecturerSpecializesInSubject(lecturerSubjects, subjectId) {
  if (!subjectId) return false;
  return (lecturerSubjects ?? []).some((row) => row.subjectId === subjectId);
}

export function lecturerSubjectAccessGranted({
  lecturer,
  lecturerSubjects,
  subjectId,
  publishedCount,
  threshold,
}) {
  if (!hasLecturerAccount(lecturer) || !subjectId) return false;
  if (!lecturerSpecializesInSubject(lecturerSubjects, subjectId)) return false;
  if (isActiveLecturer(lecturer)) return true;
  return lecturerHasFullSubjectAccess({ publishedCount, threshold });
}
