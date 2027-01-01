import { useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import {
  useGetPublicVtuBranchesQuery,
  useGetSubjectSemesterOptionsQuery,
  useLazyGetSubjectOptionsQuery,
} from "../store/contentApi";
import { pickDefaultSemesterSubject } from "../utils/publicVtuBrowse";

function normalizeSemester(value) {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function pickDefaultSemester(semesterOptions, profileSemester, selectedSemester) {
  const preferred =
    normalizeSemester(selectedSemester) ?? normalizeSemester(profileSemester);

  if (preferred != null && semesterOptions.includes(preferred)) {
    return preferred;
  }
  if (semesterOptions.includes(1)) {
    return 1;
  }
  return semesterOptions[0] ?? null;
}

function subjectSearchSemesters(defaultSemester, semesterOptions) {
  const ordered = [];
  if (defaultSemester != null) ordered.push(defaultSemester);
  if (defaultSemester !== 1 && semesterOptions.includes(1) && !ordered.includes(1)) {
    ordered.push(1);
  }
  return ordered;
}

async function fetchFirstSubject(fetchSubjectOptions, branchId, programId, semester, branchText = "") {
  const results = await fetchSubjectOptions({
    branchId,
    programId,
    semester,
    search: "",
  }).unwrap();
  // Same deterministic, stream-aware default as the picker (never a random row).
  return pickDefaultSemesterSubject(results, { branchText, semester });
}

// On the Overview dashboard, pre-fill semester + subject when nothing is
// picked yet: branch/program come from the student's saved details, semester
// prefers their current sem from that form (fallback: semester 1), then the
// first subject in that semester (fallback: semester 1 if the primary had none).
export default function useAutoSelectOverviewSubject() {
  const { profile } = useAuth();
  const {
    branchId: selectedBranchId,
    programId: selectedProgramId,
    subject,
    setSubject,
    semester,
    setSemester,
    selectionReady,
  } = useSelectedSubject();
  const [fetchSubjectOptions] = useLazyGetSubjectOptionsQuery();
  const { data: publicBranches = [] } = useGetPublicVtuBranchesQuery();
  const branchName = (publicBranches ?? []).find((branch) => String(branch?.id) === String(branchId))?.name ?? "";

  const branchId = selectedBranchId || profile?.branch_id;
  const programId = selectedProgramId || profile?.program_id;

  const { data: semesterOptions = [], isSuccess: semestersReady } = useGetSubjectSemesterOptionsQuery(
    { branchId, programId },
    { skip: !branchId || subject != null },
  );

  useEffect(() => {
    if (!selectionReady || subject != null || !branchId || !semestersReady || semesterOptions.length === 0) {
      return;
    }

    let cancelled = false;

    (async () => {
      const defaultSemester = pickDefaultSemester(semesterOptions, profile?.current_sem, semester);
      if (defaultSemester == null) return;

      setSemester(defaultSemester);

      const semestersToTry = subjectSearchSemesters(defaultSemester, semesterOptions);

      try {
        for (const sem of semestersToTry) {
          const firstSubject = await fetchFirstSubject(fetchSubjectOptions, branchId, programId, sem, branchName);
          if (cancelled) return;
          if (firstSubject) {
            setSemester(sem);
            setSubject(firstSubject);
            return;
          }
        }
      } catch (err) {
        console.error("Failed to auto-select default subject", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    selectionReady,
    subject,
    semester,
    branchId,
    programId,
    profile?.current_sem,
    semestersReady,
    semesterOptions,
    branchName,
    fetchSubjectOptions,
    setSemester,
    setSubject,
  ]);
}
