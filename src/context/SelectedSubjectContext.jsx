import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import {
  clearGuestSelectedSubject,
  clearSelectedSubject,
  loadGuestSelectedSubject,
  loadLatestSelectedSubject,
  loadSelectedSubject,
  saveGuestSelectedSubject,
  saveSelectedSubject,
} from "../utils/selectedSubjectStorage";

export const PUBLIC_VTU_UNIVERSITY_ID = "3ab5faeb-746d-471e-a626-bfa79ce126b3";
export const PUBLIC_VTU_PROGRAM_ID = "a4f19e30-8dea-42ba-9f6c-8731daf3eae8";

const SelectedSubjectContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useSelectedSubject() {
  const context = useContext(SelectedSubjectContext);
  if (!context) {
    throw new Error("useSelectedSubject must be used within SelectedSubjectProvider");
  }
  return context;
}

function normalizeId(value) {
  if (value == null || value === "") return null;
  const normalized = String(value).trim();
  return normalized || null;
}

function selectionKey(userId, branchId) {
  if (!userId || !branchId) return null;
  return `${userId}:${branchId}`;
}

// Selection is deliberately independent from profile editing. A signed-in
// student starts on the profile branch, but can browse another branch; that
// choice is then persisted under the account + selected branch key.
export function SelectedSubjectProvider({ children }) {
  const { user, profile, loading: authLoading } = useAuth();
  const [branchId, setBranchIdState] = useState(null);
  const [programId, setProgramIdState] = useState(null);
  const [universityId, setUniversityIdState] = useState(null);
  const [subject, setSubject] = useState(null);
  const [semester, setSemester] = useState(null);
  const [selectionReady, setSelectionReady] = useState(false);
  const hydratedAccountRef = useRef(undefined);

  const userId = user?.id ?? null;
  const profileBranchId = normalizeId(profile?.branch_id);
  const profileProgramId = normalizeId(profile?.program_id);
  const profileUniversityId = normalizeId(profile?.university_id);
  const authenticatedSelectionKey = selectionKey(userId, branchId);

  // Hydrate during layout so the first painted picker already has the saved
  // academic context. Guest and account records are separate storage domains.
  useLayoutEffect(() => {
    // Auth session and profile arrive separately. Keep account state gated only
    // while auth/profile is still loading, so accounts without a saved profile
    // branch (e.g. admins or incomplete profiles) still hydrate and persist
    // their selected branch, semester, and subject across all pages.
    if (userId && authLoading && !profileBranchId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectionReady(false);
      return;
    }

    const hydrationKey = userId ? `${userId}:${profileBranchId ?? "none"}` : "guest";
    if (hydratedAccountRef.current === hydrationKey) return;
    hydratedAccountRef.current = hydrationKey;

    if (userId) {
      const saved = loadLatestSelectedSubject(userId) ?? loadSelectedSubject(userId, profileBranchId);
      setBranchIdState(saved?.branchId ?? profileBranchId ?? null);
      setProgramIdState(saved?.programId ?? profileProgramId ?? null);
      setUniversityIdState(saved?.universityId ?? profileUniversityId ?? null);
      setSemester(saved?.semester ?? null);
      setSubject(saved?.subject ?? null);
      setSelectionReady(true);
      return;
    }

    const saved = loadGuestSelectedSubject();
    setBranchIdState(saved?.branchId ?? null);
    setProgramIdState(saved?.programId ?? null);
    setUniversityIdState(saved?.universityId ?? null);
    setSemester(saved?.semester ?? null);
    setSubject(saved?.subject ?? null);
    setSelectionReady(true);
  }, [authLoading, userId, profileBranchId, profileProgramId, profileUniversityId]);

  // Profile data can fill missing IDs after hydration, without overwriting a
  // valid branch chosen by the student or the restored latest selection.
  useEffect(() => {
    const hydrationKey = userId ? `${userId}:${profileBranchId ?? "none"}` : null;
    if (!userId || hydratedAccountRef.current !== hydrationKey) return;
    setProgramIdState((current) => current ?? profileProgramId);
    setUniversityIdState((current) => current ?? profileUniversityId);
    setBranchIdState((current) => current ?? profileBranchId);
  }, [userId, profileBranchId, profileProgramId, profileUniversityId]);

  useEffect(() => {
    if (!selectionReady) return;

    if (userId) {
      if (!authenticatedSelectionKey) return;
      // Preserve a branch-only/empty startup selection. Clearing only when all
      // academic scope is empty prevents reload/default effects from erasing the
      // branch the student just chose before picking a subject.
      if (branchId == null && programId == null && universityId == null && subject == null && semester == null) {
        clearSelectedSubject(userId, branchId);
        return;
      }
      saveSelectedSubject(userId, branchId, { branchId, programId, universityId, semester, subject });
      return;
    }

    if (branchId == null && programId == null && universityId == null && subject == null && semester == null) {
      clearGuestSelectedSubject();
      return;
    }
    saveGuestSelectedSubject({ branchId, programId, universityId, semester, subject });
  }, [selectionReady, userId, authenticatedSelectionKey, branchId, programId, universityId, semester, subject]);

  const setBranchId = useCallback((nextBranchId) => {
    const next = normalizeId(nextBranchId);
    setBranchIdState((current) => {
      if (current === next) return current;
      setSubject(null);
      setSemester(null);
      return next;
    });
  }, []);

  const setProgramId = useCallback((nextProgramId) => {
    const next = normalizeId(nextProgramId);
    setProgramIdState((current) => (current === next ? current : next));
  }, []);

  const setUniversityId = useCallback((nextUniversityId) => {
    const next = normalizeId(nextUniversityId);
    setUniversityIdState((current) => (current === next ? current : next));
  }, []);

  const selectAcademicContext = useCallback(
    ({ universityId: nextUni, programId: nextProg, branchId: nextBranch, semester: nextSem, subject: nextSubj }) => {
      if (nextUni !== undefined) setUniversityIdState(normalizeId(nextUni));
      if (nextProg !== undefined) setProgramIdState(normalizeId(nextProg));
      if (nextBranch !== undefined) setBranchIdState(normalizeId(nextBranch));
      if (nextSem !== undefined) setSemester(nextSem != null ? Number(nextSem) : null);
      if (nextSubj !== undefined) setSubject(nextSubj ?? null);
    },
    [],
  );

  const value = useMemo(
    () => ({
      branchId,
      setBranchId,
      programId,
      setProgramId,
      universityId,
      setUniversityId,
      subject,
      setSubject,
      semester,
      setSemester,
      selectAcademicContext,
      selectionReady,
    }),
    [
      branchId,
      setBranchId,
      programId,
      setProgramId,
      universityId,
      setUniversityId,
      subject,
      semester,
      selectAcademicContext,
      selectionReady,
    ],
  );

  return <SelectedSubjectContext.Provider value={value}>{children}</SelectedSubjectContext.Provider>;
}
