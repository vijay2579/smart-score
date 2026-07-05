import { createContext, useContext, useMemo, useState } from "react";
import { useSelectedSubject } from "./SelectedSubjectContext";

export const PaperArchiveContext = createContext(null);

export function usePaperArchive() {
  const context = useContext(PaperArchiveContext);
  if (!context) {
    throw new Error("usePaperArchive must be used within PaperArchiveProvider");
  }
  return context;
}

export function PaperArchiveProvider({ children }) {
  const { subject } = useSelectedSubject();
  const [paper, setPaper] = useState(null);
  const [lastSubjectId, setLastSubjectId] = useState(subject?.id ?? null);

  const subjectId = subject?.id ?? null;
  if (subjectId !== lastSubjectId) {
    setLastSubjectId(subjectId);
    setPaper(null);
  }

  const value = useMemo(() => ({ paper, setPaper }), [paper]);

  return <PaperArchiveContext.Provider value={value}>{children}</PaperArchiveContext.Provider>;
}
