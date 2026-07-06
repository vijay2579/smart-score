import { useCallback, useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import { hasLecturerAccount } from "../lib/lecturerAccount";
import { useGetMyLecturerSubjectsQuery } from "../store/contentApi";
import { filterByQuery } from "../utils/collegeFormUtils";

const EMPTY_LECTURER_SUBJECTS = [];

/** Subject rows for SearchableSelect — lecturer specializations only. */
export function mapLecturerSubjectsToOptions(rows) {
  return (rows ?? [])
    .filter((row) => row.subjectId)
    .map((row) => ({
      id: row.subjectId,
      canonical_name: row.canonicalName ?? row.subjectName,
      full_name: row.fullName ?? row.subjectName,
    }));
}

export default function useLecturerSubjectOptions() {
  const { profile, lecturer } = useAuth();
  const isLecturer = hasLecturerAccount(lecturer);

  const { data: lecturerSubjects = EMPTY_LECTURER_SUBJECTS, isLoading } = useGetMyLecturerSubjectsQuery(
    profile?.id,
    { skip: !profile?.id || !isLecturer },
  );

  const options = useMemo(() => mapLecturerSubjectsToOptions(lecturerSubjects), [lecturerSubjects]);

  const searchOptions = useCallback(
    async (search) => filterByQuery(options, search, ["canonical_name", "full_name"]),
    [options],
  );

  return {
    isLecturer,
    options,
    searchOptions,
    isLoading,
    hasSubjects: options.length > 0,
  };
}
