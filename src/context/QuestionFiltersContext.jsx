import { createContext, useCallback, useContext, useMemo, useState } from "react";

export const QuestionFiltersContext = createContext(null);

export function useQuestionFilterSelections() {
  const context = useContext(QuestionFiltersContext);
  if (!context) {
    throw new Error("useQuestionFilterSelections must be used within QuestionFiltersProvider");
  }
  return context;
}

export function QuestionFiltersProvider({ children }) {
  const [selectedMarks, setSelectedMarks] = useState([]);
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedAppearances, setSelectedAppearances] = useState([]);
  // Unlike the facets above (client-side filters over an already-fetched
  // pool), scheme selection triggers a server-side re-query — see
  // GlobalFilterBar/Top Questions/Key Topics/Keyword Trends, which read
  // this and pass it as a `schemeIds` query param.
  const [selectedSchemeIds, setSelectedSchemeIds] = useState([]);
  // null = page uses its default filter pool (e.g. most-appeared).
  // An array (including empty) means the page published its own pool.
  const [pageFilterPool, setPageFilterPool] = useState(null);

  const clearAll = useCallback(() => {
    // Keep prior references when already empty so consumers don't re-render
    // in a loop (e.g. syllabus search with no results yet).
    setSelectedMarks((prev) => (prev.length === 0 ? prev : []));
    setSelectedTopics((prev) => (prev.length === 0 ? prev : []));
    setSelectedTypes((prev) => (prev.length === 0 ? prev : []));
    setSelectedAppearances((prev) => (prev.length === 0 ? prev : []));
    setSelectedSchemeIds((prev) => (prev.length === 0 ? prev : []));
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
      selectedSchemeIds,
      setSelectedSchemeIds,
      pageFilterPool,
      setPageFilterPool,
      clearAll,
    }),
    [
      selectedMarks,
      selectedTopics,
      selectedTypes,
      selectedAppearances,
      selectedSchemeIds,
      pageFilterPool,
      clearAll,
    ],
  );

  return <QuestionFiltersContext.Provider value={value}>{children}</QuestionFiltersContext.Provider>;
}
