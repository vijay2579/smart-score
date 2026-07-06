import { hasLecturerAccount } from "./lecturerAccount";

/** University used to scope subject lists — student profile or lecturer profile. */
export function getSubjectUniversityId(profile, lecturer) {
  if (hasLecturerAccount(lecturer) && lecturer.universityId) {
    return lecturer.universityId;
  }
  return profile?.university_id ?? null;
}

/** Branch used to scope subject lists — student profile or lecturer profile. */
export function getSubjectBranchId(profile, lecturer) {
  if (hasLecturerAccount(lecturer) && lecturer.branchId) {
    return lecturer.branchId;
  }
  return profile?.branch_id ?? null;
}

/** Whether university + branch are set (student or lecturer profile). */
export function isAcademicProfileReady(profile, lecturer) {
  return Boolean(getSubjectUniversityId(profile, lecturer) && getSubjectBranchId(profile, lecturer));
}
