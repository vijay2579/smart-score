import { Fragment, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import AdSenseSlot from "../components/core/AdSenseSlot";
import BookmarkButton from "../components/core/BookmarkButton";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionText from "../components/core/QuestionText";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import PredictedQuestionsUnlockModal from "../components/predicted/PredictedQuestionsUnlockModal";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { ROUTES } from "../routes/paths";
import { useGetPredictedQuestionWaysQuery } from "../store/contentApi";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/StudentDetailPages.scss";
import "../styles/component/PredictedQuestionsPage.scss";

function preserveQuery(searchParams, schemeYear) {
  const next = new URLSearchParams();
  for (const key of ["branch", "sem", "subject"]) {
    const val = searchParams.get(key)?.trim();
    if (val) next.set(key, val);
  }
  if (schemeYear && Number(schemeYear) > 0) {
    next.set("scheme", String(schemeYear));
  }
  const qs = next.toString();
  return qs ? `?${qs}` : "";
}

function formatInr(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

export default function PredictedQuestionWaysPage() {
  const { questionId: rawQuestionId } = useParams();
  const questionId = rawQuestionId ? decodeURIComponent(rawQuestionId) : "";
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { subject } = useSelectedSubject();

  const stateQuestion = location.state?.question ?? null;
  const subjectId = location.state?.subjectId ?? subject?.id ?? searchParams.get("subject") ?? "";
  const schemeParam = Number(location.state?.schemeYear ?? searchParams.get("scheme") ?? 0);
  const schemeYear = schemeParam === 2022 || schemeParam === 2025 ? schemeParam : null;
  const returnTo = typeof location.state?.returnTo === "string" ? location.state.returnTo : "";
  const returnLabel =
    typeof location.state?.returnLabel === "string" && location.state.returnLabel.trim()
      ? location.state.returnLabel.trim()
      : "Back to Predicted Questions";

  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockTier, setUnlockTier] = useState("questions");

  const { data, isFetching, isError, error, refetch } = useGetPredictedQuestionWaysQuery(
    { subjectId, questionId, schemeYear },
    { skip: !subjectId || !questionId },
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [questionId]);

  const activeScheme = data?.activeSchemeYear ?? schemeYear ?? 0;
  const preservedQuery = preserveQuery(searchParams, activeScheme);
  const fallbackBackPath = returnTo || `${ROUTES.predicted}${preservedQuery}`;
  const question = data?.question ?? stateQuestion;
  const subjectForModal = subject || (subjectId ? { id: subjectId, full_name: location.state?.subjectName || "Subject" } : null);

  function handleBack() {
    if (returnTo && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fallbackBackPath);
  }

  const alternativeWays = Array.isArray(data?.alternativeWays) ? data.alternativeWays : [];
  const pastWordings = Array.isArray(data?.pastWordings) ? data.pastWordings : [];
  const hasContent = !isFetching && !isError && Boolean(data) && !data.locked;

  return (
    <PageShell className="predicted-subpage">
      <div className="student-back-bar">
        <button
          type="button"
          className="student-back-btn"
          onClick={handleBack}
          data-testid="predicted-ways-back-btn"
        >
          ← {returnLabel}
        </button>
        {subject ? (
          <span className="student-back-meta">{subjectDisplayName(subject)}</span>
        ) : null}
      </div>

      <header className="student-detail-hero">
        <div>
          <p className="student-detail-hero__eyebrow">
            Predicted Question
            {question?.rank ? ` · #${question.rank}` : ""}
            {data?.activeSyllabus ? ` · ${data.activeSyllabus.scheme} Scheme (${data.activeSyllabus.code})` : ""}
          </p>
          <h1 className="student-detail-hero__title">Multiple ways this question can be asked</h1>
          <p className="student-detail-hero__sub">
            VTU examiners often test the exact same concept using different phrasings. Study these alternative wordings and real past paper variations so you never miss a familiar question in the exam hall.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          {question?.moduleNumber ? (
            <span className="student-detail-hero__badge">Module {question.moduleNumber}</span>
          ) : null}
          {question?.probability ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {question.probability}% probability
            </span>
          ) : null}
          {question?.occurrenceCount > 0 ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              Appeared {question.occurrenceCount}×
            </span>
          ) : null}
          <span className="student-detail-hero__badge student-detail-hero__badge--muted">
            10 Marks
          </span>
        </div>
      </header>

      {question?.questionText && !data?.locked ? (
        <section className="predicted-subpage__question-card" aria-label="Predicted question">
          <div className="predicted-subpage__question-head">
            <span className="predicted-subpage__label">Core predicted question</span>
            {questionId ? <BookmarkButton questionId={questionId} prominent /> : null}
          </div>
          <QuestionText
            text={question.questionText}
            content={question.content}
            marks={question.marks || 10}
            questionId={questionId}
            subjectId={subjectId}
            size="sm"
            showFigures
          />
          <div className="predicted-subpage__cross-links">
            <Link
              to={`${ROUTES.predicted}/${encodeURIComponent(questionId)}/answer${preservedQuery}`}
              state={{
                question,
                subjectId,
                subjectName: subject ? subjectDisplayName(subject) : location.state?.subjectName,
                schemeYear: activeScheme,
                returnTo: fallbackBackPath,
                returnLabel,
              }}
              className="predicted-q-card__action predicted-q-card__action--answer"
            >
              Read 10-Mark Model Answer →
            </Link>
            {question.occurrenceCount > 0 ? (
              <Link
                to={`${ROUTES.questionAppearances}/${encodeURIComponent(questionId)}${preservedQuery}`}
                state={{
                  question: {
                    id: questionId,
                    subject_id: subjectId,
                    question_text: question.questionText,
                    content: question.content,
                    marks: question.marks,
                    occurrence_count: question.occurrenceCount,
                    topic_name: question.topicName,
                  },
                  returnTo: `${location.pathname}${preservedQuery}`,
                  returnLabel: "Back to Multiple Ways Asked",
                }}
                className="predicted-q-card__action predicted-q-card__action--ghost"
              >
                Full previous appearances ({question.occurrenceCount}×) →
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <AdSenseSlot
        placement="top"
        slotOrder={1}
        contextKey={`predicted-ways-top:${subjectId}:${questionId}`}
      />

      {!subjectId || !questionId ? (
        <div className="predicted-questions-page__state">
          <strong>Missing subject or question reference.</strong>
          <p>Return to Predicted Questions and open a question from the list.</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={handleBack}>
            Back to Predicted Questions
          </button>
        </div>
      ) : isFetching ? (
        <div className="predicted-questions-page__state" role="status" aria-live="polite">
          <Loader size="md" label="Generating multiple exam phrasings with Gemini…" />
        </div>
      ) : isError ? (
        <div className="predicted-questions-page__state predicted-questions-page__state--error" role="alert">
          <strong>We couldn&apos;t load alternative question phrasings.</strong>
          <p>{error?.message || "Please try again."}</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : data?.locked ? (
        <section className="predicted-subpage__lock-card">
          <h2>Unlock all 40 Predicted Questions</h2>
          <p>
            Question #{question?.rank || ""} is outside the free preview ({data.settings?.freeQuestionsCount ?? 5} free questions). Unlock all 40 syllabus-predicted questions and their alternative VTU phrasings via Razorpay or UPI QR.
          </p>
          <div className="predicted-questions-page__guarantee">
            <strong>100% Full Refund Guarantee:</strong> If you don&apos;t get{" "}
            <strong>
              {data.settings?.refundGuaranteeMarks ?? 110}+ marks out of{" "}
              {data.settings?.refundGuaranteeTotalMarks ?? 200}
            </strong>
            , your entire amount will be returned within{" "}
            <strong>{data.settings?.refundWindowHours ?? 24} hours</strong> — available for both Questions Only and Questions + 10-Mark Answers.
          </div>
          <div className="predicted-subpage__lock-actions">
            {data.settings?.questionsOnlyPaywallEnabled ? (
              <button
                type="button"
                className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--outline"
                onClick={() => {
                  setUnlockTier("questions");
                  setUnlockOpen(true);
                }}
              >
                Questions Only · {formatInr(data.settings?.questionsOnlyAmount ?? 99)}
              </button>
            ) : null}
            {data.settings?.answersPaywallEnabled ? (
              <button
                type="button"
                className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
                onClick={() => {
                  setUnlockTier("questions_with_answers");
                  setUnlockOpen(true);
                }}
              >
                Questions + 10-Mark Answers · {formatInr(data.settings?.questionsWithAnswersAmount ?? 249)}
              </button>
            ) : null}
          </div>
        </section>
      ) : hasContent ? (
        <>
          {data.examTip ? (
            <section className="predicted-subpage__tip" aria-label="Exam recognition tip">
              <strong>How to spot this question in the exam:</strong>
              <p>{data.examTip}</p>
            </section>
          ) : null}

          <section className="predicted-subpage__section" aria-labelledby="ways-variations-heading">
            <div className="predicted-subpage__section-head">
              <h2 id="ways-variations-heading">Alternative ways VTU can ask this question</h2>
              <span>{alternativeWays.length} exam variations</span>
            </div>

            <div className="predicted-subpage__cards">
              {alternativeWays.map((item, idx) => (
                <Fragment key={`${item.style || "way"}-${idx}`}>
                  <article className="predicted-subpage__way-card">
                    <div className="predicted-subpage__way-top">
                      <span className="predicted-subpage__way-index">Way #{idx + 1}</span>
                      <div className="predicted-subpage__way-pills">
                        {item.style ? (
                          <span className="predicted-q-card__pill">{item.style}</span>
                        ) : null}
                        <span className="predicted-q-card__pill">
                          {item.marks || 10} Marks
                        </span>
                      </div>
                    </div>
                    <p className="predicted-subpage__way-text">{item.phrasing}</p>
                    {item.focus ? (
                      <p className="predicted-subpage__way-focus">
                        <strong>Focus:</strong> {item.focus}
                      </p>
                    ) : null}
                  </article>
                  {idx === 2 && alternativeWays.length >= 4 ? (
                    <AdSenseSlot
                      placement="infeed"
                      slotOrder={2}
                      contextKey={`predicted-ways-mid:${subjectId}:${questionId}`}
                    />
                  ) : null}
                </Fragment>
              ))}
            </div>
          </section>

          {pastWordings.length > 0 ? (
            <section className="predicted-subpage__section" aria-labelledby="past-wordings-heading">
              <div className="predicted-subpage__section-head">
                <h2 id="past-wordings-heading">Actual past VTU exam wordings</h2>
                <span>{pastWordings.length} past appearances</span>
              </div>
              <div className="predicted-subpage__cards">
                {pastWordings.map((pw, idx) => (
                  <article className="predicted-subpage__past-card" key={`${pw.paperId || "past"}-${idx}`}>
                    <div className="predicted-subpage__way-top">
                      <span className="predicted-subpage__way-index">
                        {pw.examLabel || "Past Exam"}
                        {pw.examDate ? ` · ${pw.examDate}` : ""}
                      </span>
                      <div className="predicted-subpage__way-pills">
                        {pw.schemeYear ? (
                          <span className="predicted-q-card__pill">{pw.schemeYear} scheme</span>
                        ) : null}
                        {pw.questionNumber ? (
                          <span className="predicted-q-card__pill">Q{pw.questionNumber}</span>
                        ) : null}
                        {pw.marks ? (
                          <span className="predicted-q-card__pill">{pw.marks} Marks</span>
                        ) : null}
                      </div>
                    </div>
                    <p className="predicted-subpage__way-text">{pw.questionText}</p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      <StudentStudyNextBar mode="subject" />

      <AdSenseSlot
        placement="bottom"
        slotOrder={3}
        contextKey={`predicted-ways-bottom:${subjectId}:${questionId}`}
      />

      <PredictedQuestionsUnlockModal
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        subject={subjectForModal}
        initialTier={unlockTier}
        settings={data?.settings}
        access={data?.access}
        onUnlocked={() => refetch()}
      />
    </PageShell>
  );
}
