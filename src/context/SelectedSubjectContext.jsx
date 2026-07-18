import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import {
  clearSelectedSubject,
  loadSelectedSubject,
  saveSelectedSubject,
} from "../utils/selectedSubjectStorage";

export const SelectedSubjectContext = createContext(null);

export function useSelectedSubject() {
  const context = useContext(SelectedSubjectContext);
  if (!context) {
    throw new Error("useSelectedSubject must be used within SelectedSubjectProvider");
  }
  return context;
}

function selectionKey(userId, branchId) {
  if (!userId || !branchId) return null;
  return `${userId}:${branchId}`;
}

// Holds the one subject (and the semester step used to narrow the
// picker down to it) a student has picked, shared across every
// analytics page (Top Questions, Key Topics, Keyword Trends, Model
// Papers, Paper Archive) via `SubjectPicker` — so choosing a subject
// on one page carries over to the rest instead of resetting on every
// navigation. Selection is also persisted per user + branch so reloads
// keep the same semester and subject.
export function SelectedSubjectProvider({ children }) {
  const { user, profile } = useAuth();
  const [subject, setSubject] = useState(null);
  const [semester, setSemester] = useState(null);
  const [selectionReady, setSelectionReady] = useState(false);
  const hydratedKeyRef = useRef(null);
  const previousBranchIdRef = useRef(null);

  const userId = user?.id ?? null;
  const branchId = profile?.branch_id ?? null;
  const currentKey = selectionKey(userId, branchId);

  useLayoutEffect(() => {
    if (!currentKey) {
      setSelectionReady(false);
      return;
    }

    const previousBranchId = previousBranchIdRef.current;
    if (previousBranchId != null && branchId != null && previousBranchId !== branchId) {
      setSubject(null);
      setSemester(null);
      hydratedKeyRef.current = null;
    }
    previousBranchIdRef.current = branchId;

    if (branchId == null) {
      setSubject(null);
      setSemester(null);
      hydratedKeyRef.current = null;
      setSelectionReady(false);
      return;
    }

    if (hydratedKeyRef.current !== currentKey) {
      const saved = loadSelectedSubject(userId, branchId);
      if (saved) {
        setSemester(saved.semester ?? null);
        setSubject(saved.subject ?? null);
      }
      hydratedKeyRef.current = currentKey;
    }

    setSelectionReady(true);
  }, [currentKey, userId, branchId]);

  useEffect(() => {
    if (!selectionReady || !currentKey) return;

    if (subject == null && semester == null) {
      clearSelectedSubject(userId, branchId);
      return;
    }

    saveSelectedSubject(userId, branchId, { semester, subject });
  }, [selectionReady, currentKey, userId, branchId, semester, subject]);

  const value = useMemo(
    () => ({ subject, setSubject, semester, setSemester, selectionReady }),
    [subject, semester, selectionReady],
  );

  return <SelectedSubjectContext.Provider value={value}>{children}</SelectedSubjectContext.Provider>;
}
