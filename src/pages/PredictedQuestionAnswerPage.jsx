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
import { useGetPredictedQuestionAnswerQuery } from "../store/contentApi";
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

export default function PredictedQuestionAnswerPage() {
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

  const { data, isFetching, isError, error, refetch } = useGetPredictedQuestionAnswerQuery(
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
  const answer = data?.answer ?? null;
  const subjectForModal = subject || (subjectId ? { id: subjectId, full_name: location.state?.subjectName || "Subject" } : null);

  function handleBack() {
    if (returnTo && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fallbackBackPath);
  }

  const isUpgradeFromQuestions =
    data?.access?.hasQuestionsAccess &&
    !data?.access?.hasAnswersAccess &&
    data?.access?.activeTier === "questions";

  const payableAmount = isUpgradeFromQuestions
    ? Math.max(
        0,
        Number(data?.settings?.questionsWithAnswersAmount ?? 249) -
          Number(data?.settings?.questionsOnlyAmount ?? 99),
      )
    : Number(data?.settings?.questionsWithAnswersAmount ?? 249);

  const markSplit = Array.isArray(answer?.markSplit) ? answer.markSplit : [];
  const keyPoints = Array.isArray(answer?.keyPoints) ? answer.keyPoints : [];
  const examinerTips = Array.isArray(answer?.examinerTips) ? answer.examinerTips : [];

  return (
    <PageShell className="predicted-subpage">
      <div className="student-back-bar">
        <button
          type="button"
          className="student-back-btn"
          onClick={handleBack}
          data-testid="predicted-answer-back-btn"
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
            10-Mark VTU Model Answer
            {question?.rank ? ` · Question #${question.rank}` : ""}
            {data?.activeSyllabus ? ` · ${data.activeSyllabus.scheme} Scheme (${data.activeSyllabus.code})` : ""}
          </p>
          <h1 className="student-detail-hero__title">10-Mark Exam Answer</h1>
          <p className="student-detail-hero__sub">
            Structured specifically for a full 10-mark VTU university answer with clear mark allocation, technical headings, diagram or worked example guide, and examiner scoring tips.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          <span className="student-detail-hero__badge">10 Marks Default</span>
          {question?.moduleNumber ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              Module {question.moduleNumber}
            </span>
          ) : null}
          {question?.probability ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {question.probability}% probability
            </span>
          ) : null}
        </div>
      </header>

      {question?.questionText ? (
        <section className="predicted-subpage__question-card" aria-label="Predicted question">
          <div className="predicted-subpage__question-head">
            <span className="predicted-subpage__label">Question (10 Marks)</span>
            {questionId ? <BookmarkButton questionId={questionId} prominent /> : null}
          </div>
          <QuestionText
            text={question.questionText}
            content={question.content}
            marks={10}
            questionId={questionId}
            subjectId={subjectId}
            size="sm"
            showFigures
          />
          <div className="predicted-subpage__cross-links">
            <Link
              to={`${ROUTES.predicted}/${encodeURIComponent(questionId)}/ways${preservedQuery}`}
              state={{
                question,
                subjectId,
                subjectName: subject ? subjectDisplayName(subject) : location.state?.subjectName,
                schemeYear: activeScheme,
                returnTo: fallbackBackPath,
                returnLabel,
              }}
              className="predicted-q-card__action predicted-q-card__action--ways"
            >
              See multiple ways asked →
            </Link>
          </div>
        </section>
      ) : null}

      <AdSenseSlot
        placement="top"
        slotOrder={1}
        contextKey={`predicted-answer-top:${subjectId}:${questionId}`}
      />

      {!subjectId || !questionId ? (
        <div className="predicted-questions-page__state">
          <strong>Missing subject or question reference.</strong>
          <p>Return to Predicted Questions and choose a question.</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={handleBack}>
            Back to Predicted Questions
          </button>
        </div>
      ) : isFetching ? (
        <div className="predicted-questions-page__state" role="status" aria-live="polite">
          <Loader size="md" label="Preparing structured 10-mark VTU model answer…" />
        </div>
      ) : isError ? (
        <div className="predicted-questions-page__state predicted-questions-page__state--error" role="alert">
          <strong>We couldn&apos;t load the 10-mark answer right now.</strong>
          <p>{error?.message || "Please try again."}</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : data?.locked ? (
        <section className="predicted-subpage__lock-card" data-testid="predicted-answer-locked">
          <h2>Unlock 10-Mark Answers for All 40 Predicted Questions</h2>
          <p>
            Get complete, exam-ready 10-mark VTU model answers for every predicted question in this subject — including mark splits, crisp headings, diagrams/worked examples, and examiner scoring tips.
          </p>
          <ul className="predicted-subpage__lock-features">
            <li>Step-by-step 10-mark breakdown aligned with VTU valuation schemes</li>
            <li>Covers both 2022 Scheme and 2025 Scheme 40-question lists</li>
            <li>Pay instantly via Razorpay or scan UPI QR code and contact us for manual activation</li>
          </ul>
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
            <button
              type="button"
              className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
              onClick={() => setUnlockOpen(true)}
              data-testid="unlock-answer-page-btn"
            >
              {isUpgradeFromQuestions
                ? `Upgrade to 10-Mark Answers · ${formatInr(payableAmount)}`
                : `Unlock Questions + 10-Mark Answers · ${formatInr(payableAmount)}`}
            </button>
          </div>
        </section>
      ) : answer ? (
        <article className="predicted-answer-body" data-testid="predicted-answer-content">
          {markSplit.length > 0 ? (
            <section className="predicted-answer-card predicted-answer-card--split">
              <h2>VTU 10-Mark Allocation</h2>
              <div className="predicted-answer-split">
                {markSplit.map((part, idx) => (
                  <div className="predicted-answer-split__item" key={`${part.section}-${idx}`}>
                    <span className="predicted-answer-split__section">{part.section}</span>
                    <strong className="predicted-answer-split__marks">{part.marks} Marks</strong>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {answer.introduction ? (
            <section className="predicted-answer-card">
              <h2>1. Introduction &amp; Definition</h2>
              <p className="predicted-answer-card__prose">{answer.introduction}</p>
            </section>
          ) : null}

          {keyPoints.length > 0 ? (
            <section className="predicted-answer-card">
              <h2>2. Detailed Explanation</h2>
              <div className="predicted-answer-points">
                {keyPoints.map((kp, idx) => (
                  <Fragment key={`${kp.heading}-${idx}`}>
                    <div className="predicted-answer-point">
                      <h3>
                        {idx + 1}. {kp.heading}
                      </h3>
                      {kp.explanation ? <p>{kp.explanation}</p> : null}
                      {Array.isArray(kp.subPoints) && kp.subPoints.length > 0 ? (
                        <ul>
                          {kp.subPoints.map((sp, spIdx) => (
                            <li key={spIdx}>{sp}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                    {idx === Math.floor(keyPoints.length / 2) - 1 && keyPoints.length >= 3 ? (
                      <AdSenseSlot
                        placement="infeed"
                        slotOrder={2}
                        contextKey={`predicted-answer-mid:${subjectId}:${questionId}`}
                      />
                    ) : null}
                  </Fragment>
                ))}
              </div>
            </section>
          ) : null}

          {answer.diagramOrExample?.content ? (
            <section className="predicted-answer-card predicted-answer-card--diagram">
              <h2>3. {answer.diagramOrExample.title || "Diagram / Worked Example"}</h2>
              <pre className="predicted-answer-diagram">{answer.diagramOrExample.content}</pre>
            </section>
          ) : null}

          {answer.conclusion ? (
            <section className="predicted-answer-card">
              <h2>4. Conclusion</h2>
              <p className="predicted-answer-card__prose">{answer.conclusion}</p>
            </section>
          ) : null}

          {examinerTips.length > 0 ? (
            <section className="predicted-answer-card predicted-answer-card--tips">
              <h2>VTU Examiner Scoring Tips</h2>
              <ul>
                {examinerTips.map((tip, idx) => (
                  <li key={idx}>{tip}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>
      ) : null}

      <StudentStudyNextBar mode="subject" />

      <AdSenseSlot
        placement="bottom"
        slotOrder={3}
        contextKey={`predicted-answer-bottom:${subjectId}:${questionId}`}
      />

      <PredictedQuestionsUnlockModal
        open={unlockOpen}
        onClose={() => setUnlockOpen(false)}
        subject={subjectForModal}
        initialTier="questions_with_answers"
        settings={data?.settings}
        access={data?.access}
        onUnlocked={() => refetch()}
      />
    </PageShell>
  );
}
