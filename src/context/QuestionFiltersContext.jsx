import { useCallback, useMemo, useState } from "react";
import { QuestionFiltersContext } from "../hooks/useQuestionFilters";

export function QuestionFiltersProvider({ children }) {
  const [selectedMarks, setSelectedMarks] = useState([]);
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedAppearances, setSelectedAppearances] = useState([]);

  const clearAll = useCallback(() => {
    setSelectedMarks([]);
    setSelectedTopics([]);
    setSelectedTypes([]);
    setSelectedAppearances([]);
  }, []);

  const value = useMemo(
    () => ({
      selectedMarks,
      setSelectedMarks,
      selectedTopics,
      setSelectedTopics,
      selectedTypes,
      setSelectedTypes,
      selectedAppearances,
      setSelectedAppearances,
      clearAll,
    }),
    [selectedMarks, selectedTopics, selectedTypes, selectedAppearances, clearAll],
  );

  return <QuestionFiltersContext.Provider value={value}>{children}</QuestionFiltersContext.Provider>;
}
