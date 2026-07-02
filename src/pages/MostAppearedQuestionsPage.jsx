import { useEffect, useState } from "react";
import PaperViewer from "../components/core/PaperViewer";
import SubjectPicker from "../components/core/SubjectPicker";
import QuestionCard from "../components/core/QuestionCard";
import { useGetMostAppearedQuestionsQuery } from "../store/contentApi";
import { CARD, EMPTY_STATE, FORM_INPUT, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";

const MARKS_OPTIONS = [2, 3, 4, 5, 6, 8, 10, 12, 13, 14, 15, 16, 20];

export default function MostAppearedQuestionsPage() {
  const [subject, setSubject] = useState(null);
  const [marks, setMarks] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data: questions = [], isFetching } = useGetMostAppearedQuestionsQuery(
    { subjectId: subject?.id, marks: marks ? Number(marks) : undefined, search },
    { skip: !subject?.id },
  );

  return (
    <div className={PAGE_CONTAINER}>
      <h1 className={PAGE_TITLE}>Most Appeared Questions</h1>
      <p className={PAGE_SUBTITLE}>
        Ranked by how many times each question — or a semantically identical rewording of it — has shown up
        across every paper processed for this subject.
      </p>

      <SubjectPicker onChange={setSubject} className="mt-6" />

      {subject && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search within questions…"
            className={`${FORM_INPUT} max-w-xs`}
          />
          <select value={marks} onChange={(e) => setMarks(e.target.value)} className={`${FORM_INPUT} w-auto`}>
            <option value="">All marks</option>
            {MARKS_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} marks
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-6">
        {!subject && (
          <div className={EMPTY_STATE}>Pick a subject above to see its most appeared questions.</div>
        )}
        {subject && isFetching && <div className={EMPTY_STATE}>Loading questions…</div>}
        {subject && !isFetching && questions.length === 0 && (
          <div className={EMPTY_STATE}>No questions found for this subject yet.</div>
        )}
        {subject && !isFetching && questions.length > 0 && (
          <div className={CARD}>
            {questions.map((question, index) => (
              <QuestionCard key={question.id} question={question} rank={index + 1} />
            ))}
          </div>
        )}
      </div>

      {subject && <PaperViewer subjectId={subject.id} />}
    </div>
  );
}
