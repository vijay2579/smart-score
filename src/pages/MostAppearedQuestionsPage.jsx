import { useMemo, useState } from "react";
import Loader from "../components/core/Loader";
import MultiSelectFilter from "../components/core/MultiSelectFilter";
import SubjectAccessBadge from "../components/core/SubjectAccessBadge";
import SubjectPaywall from "../components/core/SubjectPaywall";
import SubjectPicker from "../components/core/SubjectPicker";
import QuestionCard from "../components/core/QuestionCard";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { FREE_QUESTION_LIMIT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { EMPTY_STATE } from "../styles/ui";

const PAGE_SHELL = "w-full pl-4 pr-4 py-3 sm:py-4";
const QUESTION_LIST = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm";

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
  const { hasAccess, isPaidSubject, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);

  const [selectedMarks, setSelectedMarks] = useState([]);
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedAppearances, setSelectedAppearances] = useState([]);

  const { data: questions = [], isFetching } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );

  const isLocked = isPaidSubject && !hasAccess;

  // The free preview has to be a FIXED set of questions, not "whatever
  // the current filter selection happens to match" — otherwise a
  // locked student can see far more than `FREE_QUESTION_LIMIT`
  // questions total just by trying different filter combinations,
  // each one surfacing a different slice of up to 10. Pinning the
  // free set to the first N questions in the unfiltered (rank) order,
  // and filtering *within* that fixed set, closes that loophole while
  // filters still degrade gracefully — a filter with no matches among
  // the free 10 just shows the empty state instead of reaching into
  // the rest of the (still locked) bank.
  const workingQuestions = isLocked ? questions.slice(0, FREE_QUESTION_LIMIT) : questions;

  // Each dropdown's own options are computed against every *other*
  // active filter (but not itself), so picking a Marks value narrows
  // what Topic/Type/Appearance show, and vice versa — only combinations
  // that still have at least one matching question are offered.
  const marksOptions = useMemo(() => {
    const relevant = workingQuestions.filter((q) =>
      questionMatches(q, { marks: [], topics: selectedTopics, types: selectedTypes, appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.marks)).map((value) => ({ value, label: `${value} marks` }));
  }, [workingQuestions, selectedTopics, selectedTypes, selectedAppearances]);

  const topicOptions = useMemo(() => {
    const relevant = workingQuestions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: [], types: selectedTypes, appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.topic_name)).map((value) => ({ value, label: value }));
  }, [workingQuestions, selectedMarks, selectedTypes, selectedAppearances]);

  const typeOptions = useMemo(() => {
    const relevant = workingQuestions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: selectedTopics, types: [], appearances: selectedAppearances }),
    );
    return uniqueSorted(relevant.map((q) => q.question_type)).map((value) => ({
      value,
      label: capitalize(value),
    }));
  }, [workingQuestions, selectedMarks, selectedTopics, selectedAppearances]);

  const appearanceOptions = useMemo(() => {
    const relevant = workingQuestions.filter((q) =>
      questionMatches(q, { marks: selectedMarks, topics: selectedTopics, types: selectedTypes, appearances: [] }),
    );
    return uniqueSorted(relevant.map((q) => q.occurrence_count)).map((value) => ({
      value,
      label: `Appeared ${value}×`,
    }));
  }, [workingQuestions, selectedMarks, selectedTopics, selectedTypes]);

  const filteredQuestions = workingQuestions.filter((q) =>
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

  const showPaywall = isLocked && questions.length > FREE_QUESTION_LIMIT;

  return (
    <div className={PAGE_SHELL}>
      <div className="relative z-10 flex flex-nowrap items-center gap-2 overflow-x-auto pb-1">
        <SubjectPicker compact className="w-64 shrink-0" />
        {subject && (
          <>
            <MultiSelectFilter
              label="Marks"
              options={marksOptions}
              selected={selectedMarks}
              onChange={setSelectedMarks}
              disabled={isLocked}
            />
            <MultiSelectFilter
              label="Topic"
              options={topicOptions}
              selected={selectedTopics}
              onChange={setSelectedTopics}
              disabled={isLocked}
            />
            <MultiSelectFilter
              label="Type"
              options={typeOptions}
              selected={selectedTypes}
              onChange={setSelectedTypes}
              disabled={isLocked}
            />
            <MultiSelectFilter
              label="Appearance"
              options={appearanceOptions}
              selected={selectedAppearances}
              onChange={setSelectedAppearances}
              disabled={isLocked}
            />
          </>
        )}
      </div>

      {subject && isPaidSubject && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <SubjectAccessBadge subjectId={subject.id} />
          {isLocked && (
            <span className="text-xs font-medium text-slate-400">Unlock this subject to use filters</span>
          )}
        </div>
      )}

      {subject && chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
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

      <div className="mt-4">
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
          <div className={QUESTION_LIST}>
            {filteredQuestions.map((question, index) => (
              <QuestionCard key={question.id} question={question} rank={index + 1} />
            ))}
          </div>
        )}
        {showPaywall && !accessLoading && <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" />}
      </div>
    </div>
  );
}
