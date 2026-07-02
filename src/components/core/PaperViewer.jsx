import { useState } from "react";
import { useGetPaperQuestionsQuery, useGetPapersForSubjectQuery } from "../../store/contentApi";
import QuestionCard from "./QuestionCard";
import { CARD, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";

function paperLabel(paper) {
  return `${paper.session} ${paper.year}`;
}

// Lets a student pick one specific year/session paper for a subject
// and read every question extracted from it, in original paper order.
export default function PaperViewer({ subjectId }) {
  const [paperId, setPaperId] = useState("");

  const { data: papers = [], isFetching: loadingPapers } = useGetPapersForSubjectQuery(subjectId, {
    skip: !subjectId,
  });
  const { data: appearances = [], isFetching: loadingQuestions } = useGetPaperQuestionsQuery(paperId, {
    skip: !paperId,
  });

  return (
    <div className="mt-8">
      <h2 className="text-base font-semibold text-slate-900">Browse a specific paper</h2>
      <p className="mt-1 text-sm text-slate-500">
        Pick a year/session to view every question extracted from that exact paper.
      </p>

      <select
        value={paperId}
        onChange={(e) => setPaperId(e.target.value)}
        disabled={loadingPapers || papers.length === 0}
        className={`${FORM_INPUT} mt-3 w-auto`}
      >
        <option value="">{loadingPapers ? "Loading papers…" : "Select a paper"}</option>
        {papers.map((paper) => (
          <option key={paper.id} value={paper.id}>
            {paperLabel(paper)}
            {paper.total_questions ? ` • ${paper.total_questions} questions` : ""}
          </option>
        ))}
      </select>

      {!loadingPapers && papers.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">No processed papers found for this subject yet.</p>
      )}

      {paperId && (
        <div className="mt-4">
          {loadingQuestions && <div className={EMPTY_STATE}>Loading paper…</div>}
          {!loadingQuestions && appearances.length === 0 && (
            <div className={EMPTY_STATE}>No questions recorded for this paper yet.</div>
          )}
          {!loadingQuestions && appearances.length > 0 && (
            <div className={CARD}>
              {appearances.map((appearance) => (
                <QuestionCard
                  key={appearance.id}
                  question={{
                    id: appearance.question?.id,
                    question_text: appearance.question_text || appearance.question?.question_text || "—",
                    marks: appearance.question?.marks,
                    difficulty: appearance.question?.difficulty,
                    topic_name: appearance.question?.topic?.name,
                  }}
                  showBookmark={Boolean(appearance.question?.id)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
