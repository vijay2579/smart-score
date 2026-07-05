import { createContext, useContext, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";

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
  const { profile } = useAuth();
  const [subject, setSubject] = useState(null);
  const [lastBranchId, setLastBranchId] = useState(profile?.branch_id ?? null);

  // A subject picked under one branch has no meaning under another —
  // clear it if the signed-in student's branch changes (or they sign
  // out and a different student signs in on the same session). Done
  // during render, comparing against the previous branch id, rather
  // than in an effect — this is a plain state adjustment in response
  // to a prop changing, not a synchronization with an external system.
  const branchId = profile?.branch_id ?? null;
  if (branchId !== lastBranchId) {
    setLastBranchId(branchId);
    setSubject(null);
  }

  const value = useMemo(() => ({ subject, setSubject }), [subject]);

  return <SelectedSubjectContext.Provider value={value}>{children}</SelectedSubjectContext.Provider>;
}
