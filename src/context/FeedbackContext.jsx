import { createContext, useCallback, useContext, useMemo, useState } from "react";
import FeedbackPanel from "../components/core/FeedbackPanel";

export const FeedbackContext = createContext(null);

export function useFeedback() {
  const context = useContext(FeedbackContext);
  if (!context) {
    throw new Error("useFeedback must be used within FeedbackProvider");
  }
  return context;
}

export function FeedbackProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false);

  const openFeedback = useCallback(() => {
    setIsOpen(true);
  }, []);

  const closeFeedback = useCallback(() => {
    setIsOpen(false);
  }, []);

  const value = useMemo(() => ({ openFeedback, closeFeedback }), [openFeedback, closeFeedback]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {isOpen && <FeedbackPanel onClose={closeFeedback} />}
    </FeedbackContext.Provider>
  );
}
