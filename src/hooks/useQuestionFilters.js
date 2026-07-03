import { createContext, useContext } from "react";

export const QuestionFiltersContext = createContext(null);

export function useQuestionFilterSelections() {
  const context = useContext(QuestionFiltersContext);
  if (!context) {
    throw new Error("useQuestionFilterSelections must be used within QuestionFiltersProvider");
  }
  return context;
}
