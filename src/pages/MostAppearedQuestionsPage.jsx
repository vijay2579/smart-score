import { useMemo, useState } from "react";
import Loader from "../components/core/Loader";
import MultiSelectFilter from "../components/core/MultiSelectFilter";
import SubjectPicker from "../components/core/SubjectPicker";
import QuestionCard from "../components/core/QuestionCard";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { CARD, EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";

function XIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function uniqueSorted(values) {
  return Array.from(new Set(values.filter((v) => v !== null && v !== undefined))).sort((a, b) =>
    typeof a === "number" ? a - b : String(a).localeCompare(String(b)),
  );
}

// A question matches once it satisfies every *non-empty* filter array
// passed in — an empty array for a category means "don't filter on
// this category", which is how each dropdown's own option list is
// computed against every filter *except* itself (faceted filtering).
function questionMatches(question, { marks, topics, types, appearances }) {
  if (marks.length > 0 && !marks.includes(question.marks)) return false;
  if (topics.length > 0 && !topics.includes(question.topic_name)) return false;
  if (types.length > 0 && !types.includes(question.question_type)) return false;
  if (appearances.length > 0 && !appearances.includes(question.occurrence_count)) return false;
  return true;
}

function FilterChip({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-xs font-medium text-slate-700">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label} filter`}
        className="cursor-pointer rounded-full p-0.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
      >
        <XIcon className="h-3 w-3" />
      </button>
    </span>
  );
}

export default function MostAppearedQuestionsPage() {
  const { subject } = useSelectedSubject();

  const [selectedMarks, setSelectedMarks] = useState([]);
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedAppearances, setSelectedAppearances] = useState([]);

  const { data: questions = [], isFetching } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );

  // Each dropdown's own options are computed against every *other*
  // active filter (but not itself), so picking a Marks value narrows
  // what Topic/Type/Appearance show, and vice versa — only combinations
  // that still have at least one matching question are offered.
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

  const filteredQuestions = questions.filter((q) =>
    questionMatches(q, {
      marks: selectedMarks,
      topics: selectedTopics,
      types: selectedTypes,
      appearances: selectedAppearances,
    }),
  );

  const chips = [
    ...selectedMarks.map((value) => ({
      key: `marks-${value}`,
      label: `${value} marks`,
      onRemove: () => setSelectedMarks((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedTopics.map((value) => ({
      key: `topic-${value}`,
      label: value,
      onRemove: () => setSelectedTopics((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedTypes.map((value) => ({
      key: `type-${value}`,
      label: capitalize(value),
      onRemove: () => setSelectedTypes((prev) => prev.filter((v) => v !== value)),
    })),
    ...selectedAppearances.map((value) => ({
      key: `appearance-${value}`,
      label: `Appeared ${value}×`,
      onRemove: () => setSelectedAppearances((prev) => prev.filter((v) => v !== value)),
    })),
  ];

  return (
    <div className={PAGE_CONTAINER}>
      <SubjectPicker />

      {subject && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <MultiSelectFilter
              label="Marks"
              options={marksOptions}
              selected={selectedMarks}
              onChange={setSelectedMarks}
            />
            <MultiSelectFilter
              label="Topic"
              options={topicOptions}
              selected={selectedTopics}
              onChange={setSelectedTopics}
            />
            <MultiSelectFilter
              label="Type"
              options={typeOptions}
              selected={selectedTypes}
              onChange={setSelectedTypes}
            />
            <MultiSelectFilter
              label="Appearance"
              options={appearanceOptions}
              selected={selectedAppearances}
              onChange={setSelectedAppearances}
            />
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((chip) => (
                <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
              ))}
              <button
                type="button"
                onClick={() => {
                  setSelectedMarks([]);
                  setSelectedTopics([]);
                  setSelectedTypes([]);
                  setSelectedAppearances([]);
                }}
                className="cursor-pointer text-xs font-semibold text-slate-500 hover:text-slate-800 hover:underline"
              >
                Clear all
              </button>
            </div>
          )}
        </div>
      )}

      <div className="mt-6">
        {!subject && (
          <div className={EMPTY_STATE}>Select a subject to see its most repeated questions.</div>
        )}
        {subject && isFetching && (
          <div className={`${EMPTY_STATE} flex items-center justify-center`}>
            <Loader label="Loading questions…" />
          </div>
        )}
        {subject && !isFetching && questions.length > 0 && filteredQuestions.length === 0 && (
          <div className={EMPTY_STATE}>No questions match the selected filters.</div>
        )}
        {subject && !isFetching && questions.length === 0 && (
          <div className={EMPTY_STATE}>No questions found for this subject yet.</div>
        )}
        {subject && !isFetching && filteredQuestions.length > 0 && (
          <div className={CARD}>
            {filteredQuestions.map((question, index) => (
              <QuestionCard key={question.id} question={question} rank={index + 1} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
