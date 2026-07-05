import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useSelectedSubject } from "./SelectedSubjectContext";

const SyllabusSearchAlertContext = createContext(null);

export function useSyllabusSearchAlert() {
  const context = useContext(SyllabusSearchAlertContext);
  if (!context) {
    throw new Error("useSyllabusSearchAlert must be used within SyllabusSearchAlertProvider");
  }
  return context;
}

export function SyllabusSearchAlertProvider({ children }) {
  const { subject } = useSelectedSubject();
  const [subjectMismatchMessage, setSubjectMismatchMessage] = useState(null);

  useEffect(() => {
    setSubjectMismatchMessage(null);
  }, [subject?.id]);

  const showSubjectMismatch = useCallback((message) => {
    setSubjectMismatchMessage(message || null);
  }, []);

  const dismissSubjectMismatch = useCallback(() => {
    setSubjectMismatchMessage(null);
  }, []);

  const value = useMemo(
    () => ({
      subjectMismatchMessage,
      showSubjectMismatch,
      dismissSubjectMismatch,
    }),
    [subjectMismatchMessage, showSubjectMismatch, dismissSubjectMismatch],
  );

  return (
    <SyllabusSearchAlertContext.Provider value={value}>
      {children}
    </SyllabusSearchAlertContext.Provider>
  );
}
