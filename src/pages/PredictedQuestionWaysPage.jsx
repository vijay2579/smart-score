import { PREDICTED_ANSWERS_VISIBLE } from "../utils/predictedFeatures";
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

function formatSimilarity(score) {
  if (score == null || !Number.isFinite(Number(score))) return null;
  const num = Number(score);
  const pct = num <= 1 ? Math.round(num * 100) : Math.round(num);
  return `${pct}% match`;
}

export default function PredictedQuestionWaysPage() {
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
  const [unlockTier, setUnlockTier] = useState("questions");

  const { data, isFetching, isError, error, refetch } = useGetPredictedQuestionWaysQuery(
    { subjectId, questionId, schemeYear },
    { skip: !subjectId || !questionId },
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
  const subjectForModal =
    subject || (subjectId ? { id: subjectId, full_name: location.state?.subjectName || "Subject" } : null);

  function handleBack() {
    if (returnTo && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fallbackBackPath);
  }

  const pastWordings = Array.isArray(data?.pastWordings) ? data.pastWordings : [];
  const distinctCount = Number(data?.distinctWordingsCount ?? pastWordings.length);
  const totalCount = Number(data?.totalAppearancesCount ?? pastWordings.length);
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
            {activeScheme ? ` · ${activeScheme} Scheme` : ""}
          </p>
          <h1 className="student-detail-hero__title">Ways this question was asked in past VTU exams</h1>
          <p className="student-detail-hero__sub">
            Real question wordings pulled directly from previous VTU exam papers in our database so you can recognize every phrasing examiners use.
          </p>
        </div>
        <div className="student-detail-hero__badges">
          {question?.moduleNumber ? (
            <span className="student-detail-hero__badge">Module {question.moduleNumber}</span>
          ) : null}
          {totalCount > 0 ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {totalCount} Past {totalCount === 1 ? "Paper" : "Papers"}
            </span>
          ) : null}
          {distinctCount > 0 ? (
            <span className="student-detail-hero__badge student-detail-hero__badge--muted">
              {distinctCount} {distinctCount === 1 ? "Wording" : "Distinct Wordings"}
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
            {PREDICTED_ANSWERS_VISIBLE ? <Link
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
              {data?.access?.hasAnswersAccess ? "Read 10-Mark Model Answer →" : "View 10-Mark Answer →"}
            </Link> : null}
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
          <Loader size="md" label="Loading previous VTU exam wordings from database…" />
        </div>
      ) : isError ? (
        <div className="predicted-questions-page__state predicted-questions-page__state--error" role="alert">
          <strong>We couldn&apos;t load past exam wordings.</strong>
          <p>{error?.message || "Please try again."}</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : data?.locked ? (
        <section className="predicted-subpage__lock-card">
          <h2>Unlock all 40 Predicted Questions</h2>
          <p>
            Question #{question?.rank || ""} is outside the free preview ({data.settings?.freeQuestionsCount ?? 5} free questions). Unlock all 40 syllabus-predicted questions and their past exam wordings via Razorpay or UPI QR.
          </p>
          <div className="predicted-questions-page__guarantee">
            <strong>100% Full Refund Guarantee:</strong> If you don&apos;t get{" "}
            <strong>
              {data.settings?.refundGuaranteeMarks ?? 110}+ marks out of{" "}
              {data.settings?.refundGuaranteeTotalMarks ?? 200}
            </strong>
            , your entire amount will be returned within{" "}
            <strong>{data.settings?.refundWindowHours ?? 24} hours</strong>.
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
            {PREDICTED_ANSWERS_VISIBLE && data.settings?.answersPaywallEnabled ? (
              <button
                type="button"
                className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
                onClick={() => {
                  setUnlockTier("questions_with_answers");
                  setUnlockOpen(true);
                }}
              >
                Questions and Answers · {formatInr(data.settings?.questionsWithAnswersAmount ?? 249)}
              </button>
            ) : null}
          </div>
        </section>
      ) : hasContent ? (
        <section
          className="predicted-subpage__section"
          aria-labelledby="past-wordings-heading"
          data-testid="predicted-ways-db-list"
        >
          <div className="predicted-subpage__section-head">
            <h2 id="past-wordings-heading">Recorded ways asked in past VTU papers</h2>
            <span>
              {pastWordings.length} {pastWordings.length === 1 ? "occurrence" : "occurrences"} · Database records
            </span>
          </div>

          {pastWordings.length === 0 ? (
            <div className="predicted-questions-page__state">
              <strong>Only the core wording is recorded so far.</strong>
              <p className="predicted-questions-page__state-hint">
                No additional past exam variations have been recorded in our database for this question yet.
              </p>
            </div>
          ) : (
            <div className="predicted-subpage__cards">
              {pastWordings.map((pw, idx) => {
                const matchLabel = formatSimilarity(pw.similarityScore);
                const paperUrl = pw.paperId
                  ? `${ROUTES.browsePaper}${
                      preservedQuery ? `${preservedQuery}&paperId=${encodeURIComponent(pw.paperId)}` : `?paperId=${encodeURIComponent(pw.paperId)}`
                    }`
                  : null;

                return (
                  <Fragment key={pw.id || `${pw.paperId || "past"}-${idx}`}>
                    <article
                      className="predicted-subpage__past-card"
                      data-testid={`predicted-way-db-card-${idx + 1}`}
                    >
                      <div className="predicted-subpage__way-top">
                        <div className="predicted-subpage__way-title-group">
                          <span className="predicted-subpage__way-rank">Way #{idx + 1}</span>
                          <span className="predicted-subpage__way-index">{pw.examLabel}</span>
                          {pw.printedSubjectCode ? (
                            <span className="predicted-q-card__pill">{pw.printedSubjectCode}</span>
                          ) : null}
                        </div>
                        <div className="predicted-subpage__way-pills">
                          {pw.schemeYear ? (
                            <span className="predicted-q-card__pill">{pw.schemeYear} Scheme</span>
                          ) : null}
                          {pw.questionNumber ? (
                            <span className="predicted-q-card__pill">
                              {/^q\.?\s*/i.test(String(pw.questionNumber).trim())
                                ? String(pw.questionNumber).trim()
                                : `Q.${pw.questionNumber}`}
                            </span>
                          ) : null}
                          {pw.marks ? (
                            <span className="predicted-q-card__pill">{pw.marks} Marks</span>
                          ) : null}
                          {matchLabel ? (
                            <span className="predicted-q-card__pill predicted-q-card__pill--blue">
                              {matchLabel}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="predicted-subpage__way-body">
                        <QuestionText
                          text={pw.questionText}
                          content={pw.content}
                          marks={pw.marks || 10}
                          questionId={pw.questionId || questionId}
                          subjectId={subjectId}
                          size="sm"
                          showFigures
                        />
                      </div>

                      {paperUrl ? (
                        <div className="predicted-subpage__way-footer">
                          <Link
                            to={paperUrl}
                            className="predicted-subpage__paper-link"
                          >
                            Open full paper →
                          </Link>
                        </div>
                      ) : null}
                    </article>

                    {idx === 2 && pastWordings.length >= 4 ? (
                      <AdSenseSlot
                        placement="infeed"
                        slotOrder={2}
                        contextKey={`predicted-ways-mid:${subjectId}:${questionId}`}
                      />
                    ) : null}
                  </Fragment>
                );
              })}
            </div>
          )}
        </section>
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
