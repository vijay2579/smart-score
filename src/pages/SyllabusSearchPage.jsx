import { useEffect, useMemo, useState } from "react";
import PageShell from "../components/core/PageShell";
import QuestionCard from "../components/core/QuestionCard";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useAuth } from "../hooks/useAuth";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import {
  FREE_QUESTION_LIMIT,
  useSubjectAccess,
} from "../hooks/useSubjectAccess";
import { useSearchBySyllabusMutation } from "../store/contentApi";
import "../styles/component/SyllabusSearchPage.scss";
import {
  BANNER_ERROR,
  BTN_PRIMARY,
  CONTENT_CARD,
  EMPTY_STATE,
  FORM_INPUT,
} from "../styles/ui";

const MAX_CHARS = 8_000;

const AI_NAMES = ["Gemini", "Claude", "Sonnet", "Manus"];

function SyllabusSearchProgress() {
  return (
    <div
      className="syllabus-search__progress"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="syllabus-search__spinner" aria-hidden="true" />
      <p className="syllabus-search__progress-status">
        <span className="syllabus-search__progress-names">
          {AI_NAMES.map((name, index) => (
            <span key={name}>
              <strong>{name}</strong>
              {index < AI_NAMES.length - 2
                ? ", "
                : index === AI_NAMES.length - 2
                  ? " & "
                  : ""}
            </span>
          ))}
        </span>
        {" "}
        are working together to get the best result…
      </p>
    </div>
  );
}

export default function SyllabusSearchPage() {
  const { profile } = useAuth();
  const { subject } = useSelectedSubject();
  const {
    hasAccess,
    isPaidSubject,
    pricing,
    isLoading: accessLoading,
  } = useSubjectAccess(subject?.id);
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  const [searchBySyllabus, { isLoading, error }] =
    useSearchBySyllabusMutation();

  const profileReady = Boolean(profile?.university_id && profile?.branch_id);
  const questions = result?.questions ?? [];
  const isLocked = isPaidSubject && !hasAccess;

  // Drop prior results when the subject changes so we never show
  // another subject's matches under the newly selected subject.
  useEffect(() => {
    setResult(null);
  }, [subject?.id]);

  const workingQuestions = useMemo(
    () => (isLocked ? questions.slice(0, FREE_QUESTION_LIMIT) : questions),
    [isLocked, questions],
  );

  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);
  const showPaywall = isLocked && questions.length > FREE_QUESTION_LIMIT;
  const canSearch =
    Boolean(subject?.id) &&
    profileReady &&
    text.trim().length > 0 &&
    !isLoading;

  async function handleSearch(event) {
    event.preventDefault();
    if (!canSearch) return;

    try {
      const data = await searchBySyllabus({
        subjectId: subject.id,
        text: text.trim(),
      }).unwrap();
      setResult(data);
    } catch {
      setResult(null);
    }
  }

  const errorMessage =
    error?.data?.message ||
    error?.message ||
    (error ? "Couldn't analyse that text. Please try again." : null);

  return (
    <PageShell>
      <form className="syllabus-search" onSubmit={handleSearch}>
        <div className="syllabus-search__intro">
          <h1 className="syllabus-search__title">Syllabus search</h1>
          <p className="syllabus-search__desc">
            Paste topics or notes from your syllabus. Gemini extracts topics and
            keywords from your text, then we search only the selected subject in
            your university and branch — never other subjects.
          </p>
        </div>

        <label className="syllabus-search__label" htmlFor="syllabus-paste">
          Topics / syllabus notes
        </label>

        {!profileReady || !subject ? (
          <div
            className="syllabus-search__blocked"
            role="status"
            aria-live="polite"
          >
            <span className="syllabus-search__blocked-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5" />
                <path d="M12 16h.01" />
              </svg>
            </span>
            <div className="syllabus-search__blocked-copy">
              <p className="syllabus-search__blocked-title">
                {!profileReady ? "Profile incomplete" : "No subject selected"}
              </p>
              <p className="syllabus-search__blocked-message">
                {!profileReady
                  ? "Open Profile and set your university and branch, then pick a subject from the bar above."
                  : "Choose a subject from the subject picker in the bar above to unlock Topics / syllabus notes."}
              </p>
            </div>
            <span className="syllabus-search__blocked-arrow" aria-hidden="true">
              ↑
            </span>
          </div>
        ) : isLoading ? (
          <SyllabusSearchProgress />
        ) : (
          <>
            <textarea
              id="syllabus-paste"
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
              rows={8}
              placeholder="Paste unit names, topics, or notes here — e.g. Unit 2: Normalization, ER diagrams, relational algebra…"
              className={`${FORM_INPUT} syllabus-search__textarea`}
            />
            <div className="syllabus-search__meta">
              <span>
                {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
              </span>
              <button
                type="submit"
                disabled={!canSearch}
                className={`${BTN_PRIMARY} syllabus-search__submit`}
              >
                Find questions
              </button>
            </div>
          </>
        )}
      </form>

      {errorMessage && <p className={`${BANNER_ERROR} mt-4`}>{errorMessage}</p>}

      {!isLoading && result && (
        <div className="syllabus-search__results mt-4">
          {questions.length === 0 ? (
            <div className={EMPTY_STATE}>
              {result.message ||
                "No questions matched those topics for this subject."}
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className={EMPTY_STATE}>
              No questions match the selected filters.
            </div>
          ) : (
            <>
              <p className="syllabus-search__count">
                {questions.length} question{questions.length === 1 ? "" : "s"}{" "}
                matched
                {isLocked ? ` · showing ${FREE_QUESTION_LIMIT} free` : ""}
              </p>
              <div className={CONTENT_CARD}>
                {filteredQuestions.map((question, index) => (
                  <QuestionCard
                    key={question.id}
                    question={question}
                    rank={index + 1}
                  />
                ))}
              </div>
            </>
          )}

          {showPaywall && !accessLoading && (
            <SubjectPaywall
              subject={subject}
              pricing={pricing}
              className="mt-4"
            />
          )}
        </div>
      )}
    </PageShell>
  );
}
