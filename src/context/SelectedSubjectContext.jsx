import { createContext, useContext, useEffect, useMemo, useState } from "react";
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
  const [lastBranchId, setLastBranchId] = useState(profile?.branch_id ?? null);

  const userId = user?.id ?? null;
  const branchId = profile?.branch_id ?? null;

  // A subject (and its semester step) picked under one branch has no
  // meaning under another — clear both if the signed-in student's
  // branch changes (or they sign out and a different student signs in
  // on the same session). Done during render, comparing against the
  // previous branch id, rather than in an effect — this is a plain
  // state adjustment in response to a prop changing, not a
  // synchronization with an external system.
  if (branchId !== lastBranchId) {
    setLastBranchId(branchId);
    setSubject(null);
    setSemester(null);
    setSelectionReady(false);
  }

  useEffect(() => {
    if (!userId || !branchId) {
      setSelectionReady(true);
      return;
    }

    const saved = loadSelectedSubject(userId, branchId);
    if (saved) {
      setSemester(saved.semester ?? null);
      setSubject(saved.subject ?? null);
    }
    setSelectionReady(true);
  }, [userId, branchId]);

  useEffect(() => {
    if (!selectionReady || !userId || !branchId) return;

    if (subject == null && semester == null) {
      clearSelectedSubject(userId, branchId);
      return;
    }

    saveSelectedSubject(userId, branchId, { semester, subject });
  }, [selectionReady, userId, branchId, semester, subject]);

  const value = useMemo(
    () => ({ subject, setSubject, semester, setSemester, selectionReady }),
    [subject, semester, selectionReady],
  );

  return <SelectedSubjectContext.Provider value={value}>{children}</SelectedSubjectContext.Provider>;
}
