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
import { PREDICTED_ANSWERS_VISIBLE } from "../utils/predictedFeatures";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/StudentDetailPages.scss";
import "../styles/component/PredictedQuestionsPage.scss";

function preserveQuery(searchParams, schemeYear, selection = {}) {
  const next = new URLSearchParams();
  const branchVal = searchParams.get("branch")?.trim() || (selection.branchId ? String(selection.branchId) : "");
  const semVal = searchParams.get("sem")?.trim() || (selection.semester != null ? String(selection.semester) : "");
  const subjectVal = searchParams.get("subject")?.trim() || (selection.subjectId ? String(selection.subjectId) : "");
  if (branchVal) next.set("branch", branchVal);
  if (semVal) next.set("sem", semVal);
  if (subjectVal) next.set("subject", subjectVal);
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

function LockIcon({ size = 24 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="11" width="16" height="10" rx="2.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
      <circle cx="12" cy="16" r="1.25" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function PredictedQuestionAnswerPage() {
  const { questionId: rawQuestionId } = useParams();
  const questionId = rawQuestionId ? decodeURIComponent(rawQuestionId) : "";
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { branchId, semester, subject } = useSelectedSubject();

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
    { skip: !PREDICTED_ANSWERS_VISIBLE || !subjectId || !questionId },
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [questionId]);

  const activeScheme = data?.activeSchemeYear ?? schemeYear ?? 0;
  const preservedQuery = preserveQuery(searchParams, activeScheme, {
    branchId,
    semester,
    subjectId: subjectId || subject?.id,
  });
  const fallbackBackPath = returnTo || `${ROUTES.predicted}${preservedQuery}`;
  const question = data?.question ?? stateQuestion;
  const answer = data?.answer ?? null;
  const subjectForModal =
    subject || (subjectId ? { id: subjectId, full_name: location.state?.subjectName || "Subject" } : null);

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

  // Model answers are temporarily hidden from students (no Gemini call is
  // made: the query above is skipped) until pricing/refund terms are final.
  if (!PREDICTED_ANSWERS_VISIBLE) {
    return (
      <PageShell className="predicted-subpage">
        <div className="student-back-bar">
          <button type="button" className="student-back-btn" onClick={handleBack}>
            ← {returnLabel}
          </button>
          {subject ? (
            <span className="student-back-meta">{subjectDisplayName(subject)}</span>
          ) : null}
        </div>
        <section className="predicted-subpage__lock-card" data-testid="predicted-answer-hidden">
          <h2>10-mark model answers are coming soon</h2>
          <p>
            We&apos;re finalising the 10-mark VTU model answers for these predicted questions. Until then, use
            <strong> Ways asked in past exams</strong> and the free predicted questions to prepare.
          </p>
          <div className="predicted-subpage__lock-actions">
            <Link
              to={`${ROUTES.predicted}/${encodeURIComponent(questionId)}/ways${preservedQuery}`}
              className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
            >
              Ways asked in past exams →
            </Link>
            <button
              type="button"
              className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--outline"
              onClick={handleBack}
            >
              ← {returnLabel}
            </button>
          </div>
        </section>
      </PageShell>
    );
  }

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
            {activeScheme ? ` · ${activeScheme} Scheme` : ""}
          </p>
          <h1 className="student-detail-hero__title">10-Mark Exam Answer</h1>
          <p className="student-detail-hero__sub">
            Structured for a full 10-mark VTU university answer with mark allocation, clear headings, diagram or worked example, and examiner tips.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          <span className="student-detail-hero__badge">10 Marks Default</span>
          {question?.moduleNumber ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              Module {question.moduleNumber}
            </span>
          ) : null}
          {question?.occurrenceCount > 0 ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              Asked {question.occurrenceCount}×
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
              Ways asked in past exams →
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
        <section
          className="predicted-answer-blurred-shell"
          data-testid="predicted-answer-locked"
          aria-label="Locked 10-mark answer preview"
        >
          <div className="predicted-answer-blurred-sheet" aria-hidden="true">
            <div className="predicted-answer-card predicted-answer-card--split">
              <h2>VTU 10-Mark Allocation</h2>
              <div className="predicted-answer-split">
                <div className="predicted-answer-split__item">
                  <span className="predicted-answer-split__section">Definition &amp; Overview</span>
                  <strong className="predicted-answer-split__marks">2 Marks</strong>
                </div>
                <div className="predicted-answer-split__item">
                  <span className="predicted-answer-split__section">Core Architecture &amp; Points</span>
                  <strong className="predicted-answer-split__marks">4 Marks</strong>
                </div>
                <div className="predicted-answer-split__item">
                  <span className="predicted-answer-split__section">Diagram / Worked Example</span>
                  <strong className="predicted-answer-split__marks">3 Marks</strong>
                </div>
                <div className="predicted-answer-split__item">
                  <span className="predicted-answer-split__section">Summary &amp; Applications</span>
                  <strong className="predicted-answer-split__marks">1 Mark</strong>
                </div>
              </div>
            </div>

            <div className="predicted-answer-card">
              <h2>1. Introduction &amp; Definition</h2>
              <p className="predicted-answer-card__prose">
                A precise VTU-ready technical definition explaining the core concept, why it matters in syllabus Module{" "}
                {question?.moduleNumber || 1}, and how it connects to real system workflows.
              </p>
            </div>

            <div className="predicted-answer-card">
              <h2>2. Detailed Explanation</h2>
              <div className="predicted-answer-points">
                <div className="predicted-answer-point">
                  <h3>1. Primary Mechanism &amp; Structural Components</h3>
                  <p>
                    Step-by-step explanation organized with clean sub-headings, exact technical keywords, and logical flow aligned with VTU evaluation keys.
                  </p>
                </div>
                <div className="predicted-answer-point">
                  <h3>2. Operational Workflow &amp; Key Rules</h3>
                  <p>
                    Clear breakdown of inputs, constraints, state transitions, and practical trade-offs commonly checked by examiners for full marks.
                  </p>
                </div>
                <div className="predicted-answer-point">
                  <h3>3. Advantages, Limitations &amp; Use Cases</h3>
                  <p>
                    Concise comparison points and real engineering applications so you can easily write 2.5–3 full pages neatly in the exam booklet.
                  </p>
                </div>
              </div>
            </div>

            <div className="predicted-answer-card">
              <h2>3. Labelled Diagram / Worked Example</h2>
              <pre className="predicted-answer-diagram">
{`+--------------------+      +--------------------+      +--------------------+
|  Input / Schema    | ---> |  Core Processing   | ---> |  Verified Output   |
+--------------------+      +--------------------+      +--------------------+`}
              </pre>
            </div>
          </div>

          <div className="predicted-answer-blurred-overlay">
            <div className="predicted-answer-lock-panel">
              <div className="predicted-locked-section__icon-wrap">
                <LockIcon size={24} />
              </div>
              <h2>10-Mark Answer Locked</h2>
              <p>
                Unlock full 10-mark VTU model answers for all 40 predicted questions in this subject — covering both 2022 &amp; 2025 schemes.
              </p>
              <div className="predicted-questions-page__guarantee">
                <strong>100% Full Refund Guarantee:</strong> If you don&apos;t get{" "}
                <strong>
                  {data.settings?.refundGuaranteeMarks ?? 110}+ marks out of{" "}
                  {data.settings?.refundGuaranteeTotalMarks ?? 200}
                </strong>
                , your entire amount is returned within{" "}
                <strong>{data.settings?.refundWindowHours ?? 24} hours</strong> — applies to both plans.
              </div>
              <button
                type="button"
                className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
                onClick={() => setUnlockOpen(true)}
                data-testid="unlock-answer-page-btn"
              >
                {isUpgradeFromQuestions
                  ? `Upgrade to Questions and Answers · ${formatInr(payableAmount)}`
                  : `Unlock Questions and Answers · ${formatInr(payableAmount)}`}
              </button>
              <span className="predicted-answer-lock-panel__hint">
                Pay via Razorpay or UPI QR code
              </span>
            </div>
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
