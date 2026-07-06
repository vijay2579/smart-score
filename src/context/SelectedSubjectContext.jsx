import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { getSubjectBranchId } from "../lib/subjectBranch";

export const SelectedSubjectContext = createContext(null);

export function useSelectedSubject() {
  const context = useContext(SelectedSubjectContext);
  if (!context) {
    throw new Error("useSelectedSubject must be used within SelectedSubjectProvider");
  }
  return context;
}

// Holds the one subject a student has picked, shared across every
// analytics page (Top Questions, Key Topics, Keyword Trends, Model
// Papers, Paper Archive) via `SubjectPicker` — so choosing a subject
// on one page carries over to the rest instead of resetting on every
// navigation.
export function SelectedSubjectProvider({ children }) {
  const { profile, lecturer } = useAuth();
  const [subject, setSubject] = useState(null);
  const branchId = getSubjectBranchId(profile, lecturer);
  const lastBranchIdRef = useRef(branchId);

  // A subject picked under one branch has no meaning under another —
  // clear it if the signed-in user's branch changes (student or lecturer).
  useEffect(() => {
    if (branchId === lastBranchIdRef.current) return;
    lastBranchIdRef.current = branchId;
    setSubject(null);
  }, [branchId]);

  const value = useMemo(() => ({ subject, setSubject }), [subject]);

  return <SelectedSubjectContext.Provider value={value}>{children}</SelectedSubjectContext.Provider>;
}
