import { createContext, useCallback, useContext, useMemo, useState } from "react";
import FeedbackPanel from "../components/core/FeedbackPanel";
import RatingPanel from "../components/core/RatingPanel";

const FeedbackContext = createContext(null);

export function useFeedback() {
  const context = useContext(FeedbackContext);
  if (!context) {
    throw new Error("useFeedback must be used within FeedbackProvider");
  }
  return context;
}

export function FeedbackProvider({ children }) {
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isRatingOpen, setIsRatingOpen] = useState(false);

  const openFeedback = useCallback(() => {
    setIsRatingOpen(false);
    setIsFeedbackOpen(true);
  }, []);

  const closeFeedback = useCallback(() => {
    setIsFeedbackOpen(false);
  }, []);

  const openRating = useCallback(() => {
    setIsFeedbackOpen(false);
    setIsRatingOpen(true);
  }, []);

  const closeRating = useCallback(() => {
    setIsRatingOpen(false);
  }, []);

  const value = useMemo(
    () => ({ openFeedback, closeFeedback, openRating, closeRating }),
    [openFeedback, closeFeedback, openRating, closeRating],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {isFeedbackOpen && <FeedbackPanel onClose={closeFeedback} />}
      {isRatingOpen && <RatingPanel onClose={closeRating} />}
    </FeedbackContext.Provider>
  );
}
