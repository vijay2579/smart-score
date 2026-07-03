import { useMemo, useState } from "react";
import { PaperArchiveContext } from "../hooks/usePaperArchive";
import { useSelectedSubject } from "../hooks/useSelectedSubject";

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
