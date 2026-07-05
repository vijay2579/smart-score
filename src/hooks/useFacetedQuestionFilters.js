import { useMemo } from "react";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import { buildFilterChips, capitalize, questionMatches, uniqueSorted } from "../utils/questionFilters";

export default function useFacetedQuestionFilters(questions) {
  const {
    selectedMarks,
    setSelectedMarks,
    selectedTopics,
    setSelectedTopics,
    selectedTypes,
    setSelectedTypes,
    selectedAppearances,
    setSelectedAppearances,
    clearAll,
  } = useQuestionFilterSelections();

  const marksOptions = useMemo(() => {
    const relevant = questions.filter((q) =>
      questionMatches(q, { marks: [], topics: selectedTopics, types: selectedTypes, appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.marks)).map((value) => ({ value, label: `${value} marks` }));
  }, [questions, selectedTopics, selectedTypes, selectedAppearances]);

  const topicOptions = useMemo(() => {
    const relevant = questions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: [], types: selectedTypes, appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.topic_name)).map((value) => ({ value, label: value }));
  }, [questions, selectedMarks, selectedTypes, selectedAppearances]);

  const typeOptions = useMemo(() => {
    const relevant = questions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: selectedTopics, types: [], appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.question_type)).map((value) => ({
      value,
      label: capitalize(value),
    }));
  }, [questions, selectedMarks, selectedTopics, selectedAppearances]);

  const appearanceOptions = useMemo(() => {
    const relevant = questions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: selectedTopics, types: selectedTypes, appearances: [] }),
    );
    return uniqueSorted(relevant.map((q) => q.occurrence_count)).map((value) => ({
      value,
      label: `Appeared ${value}×`,
    }));
  }, [questions, selectedMarks, selectedTopics, selectedTypes]);

  const filteredQuestions = useMemo(
    () =>
      questions.filter((q) =>
        questionMatches(q, {
          marks: selectedMarks,
          topics: selectedTopics,
          types: selectedTypes,
          appearances: selectedAppearances,
        }),
      ),
    [questions, selectedMarks, selectedTopics, selectedTypes, selectedAppearances],
  );

  const chips = useMemo(
    () =>
      buildFilterChips({
        selectedMarks,
        selectedTopics,
        selectedTypes,
        selectedAppearances,
        setSelectedMarks,
        setSelectedTopics,
        setSelectedTypes,
        setSelectedAppearances,
      }),
    [selectedMarks, selectedTopics, selectedTypes, selectedAppearances, setSelectedMarks, setSelectedTopics, setSelectedTypes, setSelectedAppearances],
  );

  return {
    marksOptions,
    topicOptions,
    typeOptions,
    appearanceOptions,
    filteredQuestions,
    chips,
    clearAll,
  };
}
