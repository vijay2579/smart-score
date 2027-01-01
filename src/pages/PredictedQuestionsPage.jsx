import { Fragment, useMemo, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import AdSenseSlot from "../components/core/AdSenseSlot";
import BookmarkButton from "../components/core/BookmarkButton";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionText from "../components/core/QuestionText";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import PredictedQuestionsUnlockModal from "../components/predicted/PredictedQuestionsUnlockModal";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { ROUTES } from "../routes/paths";
import { useGetPredictedQuestionsPackQuery } from "../store/contentApi";
import { EMPTY_STATE } from "../styles/ui";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/PredictedQuestionsPage.scss";

function formatInr(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

function buildPreservedQuery(searchParams, schemeYear) {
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

function probabilityLabel(value) {
  const num = Number(value ?? 0);
  if (num >= 85) return { text: `${num}% · Very High`, tone: "high" };
  if (num >= 70) return { text: `${num}% · Strong`, tone: "medium" };
  if (num > 0) return { text: `${num}% · Probable`, tone: "normal" };
  return null;
}

export default function PredictedQuestionsPage() {
  const { subject } = useSelectedSubject();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSchemeParam = Number(searchParams.get("scheme") || 0);
  const requestedScheme = urlSchemeParam === 2022 || urlSchemeParam === 2025 ? urlSchemeParam : null;

  const [activeModule, setActiveModule] = useState("all");
  const [moduleScopeKey, setModuleScopeKey] = useState("");
  const [unlockModal, setUnlockModal] = useState({ open: false, tier: "questions_with_answers" });

  const {
    data: pack,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetPredictedQuestionsPackQuery(
    { subjectId: subject?.id, schemeYear: requestedScheme },
    { skip: !subject?.id },
  );

  const nextScopeKey = `${subject?.id || ""}:${pack?.activeSchemeYear || ""}`;
  if (nextScopeKey !== moduleScopeKey) {
    setModuleScopeKey(nextScopeKey);
    setActiveModule("all");
  }

  const subjectName = subject ? subjectDisplayName(subject) : "";
  const availableSchemes = useMemo(
    () => (Array.isArray(pack?.availableSchemes) ? pack.availableSchemes : []),
    [pack],
  );
  const questions = useMemo(
    () => (Array.isArray(pack?.questions) ? pack.questions : []),
    [pack],
  );

  const moduleTabs = useMemo(() => {
    const counts = new Map();
    for (const q of questions) {
      const modNum = Number(q.moduleNumber || 0);
      if (modNum >= 1 && modNum <= 5) {
        counts.set(modNum, (counts.get(modNum) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => a[0] - b[0]);
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    if (activeModule === "all") return questions;
    return questions.filter((q) => String(q.moduleNumber) === String(activeModule));
  }, [activeModule, questions]);

  const activeSchemeYear = pack?.activeSchemeYear || requestedScheme || 0;
  const preservedQuery = buildPreservedQuery(searchParams, activeSchemeYear);
  const currentReturnUrl = `${location.pathname}${preservedQuery}`;

  function handleSchemeSelect(schemeYear) {
    const next = new URLSearchParams(searchParams);
    next.set("scheme", String(schemeYear));
    setSearchParams(next, { replace: true });
  }

  function openUnlock(tier) {
    setUnlockModal({ open: true, tier });
  }

  if (!subject) {
    return (
      <PageShell className="predicted-questions-page">
        <div className={EMPTY_STATE}>
          Select your branch, semester, and subject above to view the 40 syllabus-based Predicted Questions.
        </div>
      </PageShell>
    );
  }

  const settings = pack?.settings;
  const access = pack?.access;
  const hasQuestionsAccess = Boolean(access?.hasQuestionsAccess);
  const hasAnswersAccess = Boolean(access?.hasAnswersAccess);
  const needsQuestionsUnlock = Boolean(settings?.questionsOnlyPaywallEnabled && !hasQuestionsAccess);
  const needsAnswersUnlock = Boolean(settings?.answersPaywallEnabled && !hasAnswersAccess);
  const showPricingBanner = Boolean(pack?.eligible && (needsQuestionsUnlock || needsAnswersUnlock));
  const guaranteeMarks = Number(settings?.refundGuaranteeMarks ?? 110);
  const guaranteeTotal = Number(settings?.refundGuaranteeTotalMarks ?? 200);
  const refundHours = Number(settings?.refundWindowHours ?? 24);

  const upgradeAnswersAmount =
    hasQuestionsAccess && !hasAnswersAccess && access?.activeTier === "questions"
      ? Math.max(
          0,
          Number(settings?.questionsWithAnswersAmount ?? 249) -
            Number(settings?.questionsOnlyAmount ?? 99),
        )
      : Number(settings?.questionsWithAnswersAmount ?? 249);

  return (
    <PageShell className="predicted-questions-page">
      {isLoading || (isFetching && !pack) ? (
        <div className="predicted-questions-page__state" role="status" aria-live="polite">
          <Loader
            size="md"
            label="Preparing 40 syllabus-based predicted questions…"
          />
          <p className="predicted-questions-page__state-hint">
            Matching official VTU syllabus modules with past exam patterns. First generation can take a few seconds.
          </p>
        </div>
      ) : isError ? (
        <div className="predicted-questions-page__state predicted-questions-page__state--error" role="alert">
          <strong>We couldn&apos;t load Predicted Questions right now.</strong>
          <p>{error?.message || "Please try again in a moment."}</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : !pack?.eligible ? (
        <section className="predicted-questions-page__ineligible">
          <p className="predicted-questions-page__eyebrow">Predicted Questions</p>
          <h1 className="predicted-questions-page__title">{subjectName}</h1>
          <p className="predicted-questions-page__ineligible-msg">
            {pack?.ineligibleReason ||
              `Predicted Questions require at least ${pack?.minCompletedPapers ?? 4} completed past papers (${pack?.completedPaperCount ?? 0} available so far).`}
          </p>
          <div className="predicted-questions-page__ineligible-meta">
            <span>
              Available papers: <strong>{pack?.completedPaperCount ?? 0}</strong> / {pack?.minCompletedPapers ?? 4} required
            </span>
          </div>
          <div className="predicted-questions-page__ineligible-links">
            <Link to={`${ROUTES.mostAppeared}${preservedQuery}`} className="predicted-questions-page__action-btn">
              Browse Top Questions →
            </Link>
            <Link to={`${ROUTES.browsePaper}${preservedQuery}`} className="predicted-questions-page__action-btn predicted-questions-page__action-btn--ghost">
              Open Previous Papers →
            </Link>
          </div>
          <StudentStudyNextBar mode="subject" />
        </section>
      ) : (
        <>
          <header className="predicted-questions-page__hero">
            <div className="predicted-questions-page__hero-main">
              <p className="predicted-questions-page__eyebrow">Useful AI Insights · Syllabus Prediction</p>
              <h1 className="predicted-questions-page__title">
                Predicted Questions — {subjectName}
              </h1>
              <p className="predicted-questions-page__subtitle">
                40 high-probability exam questions predicted from the official VTU syllabus and{" "}
                <strong>{pack.completedPaperCount}</strong> completed past papers, with multiple ways each question can be asked and 10-mark model answers.
              </p>
            </div>

            <div className="predicted-questions-page__hero-badges">
              {pack.activeSyllabus ? (
                <span className="predicted-questions-page__badge predicted-questions-page__badge--primary">
                  {pack.activeSyllabus.scheme} Scheme · {pack.activeSyllabus.code}
                </span>
              ) : null}
              <span className="predicted-questions-page__badge">
                {pack.totalQuestions} Predicted Questions
              </span>
              <span className="predicted-questions-page__badge">
                {pack.completedPaperCount} Past Papers Analyzed
              </span>
              {hasAnswersAccess ? (
                <span className="predicted-questions-page__badge predicted-questions-page__badge--success">
                  Full Access · Questions + 10-Mark Answers
                </span>
              ) : hasQuestionsAccess ? (
                <span className="predicted-questions-page__badge predicted-questions-page__badge--success">
                  40 Questions Unlocked
                </span>
              ) : (
                <span className="predicted-questions-page__badge predicted-questions-page__badge--amber">
                  {settings?.freeQuestionsCount ?? 5} Free Preview Questions
                </span>
              )}
            </div>
          </header>

          {availableSchemes.length > 0 ? (
            <section
              className="predicted-questions-page__scheme-bar"
              aria-label="VTU Syllabus Scheme Switcher"
            >
              <div className="predicted-questions-page__scheme-copy">
                <span className="predicted-questions-page__scheme-label">Syllabus Prediction List:</span>
                {availableSchemes.length > 1 ? (
                  <span className="predicted-questions-page__scheme-hint">
                    Switch between 2022 and 2025 VTU scheme syllabi
                  </span>
                ) : null}
              </div>
              <div className="predicted-questions-page__scheme-tabs" role="tablist">
                {availableSchemes.map((scheme) => {
                  const isActive = Number(scheme.scheme) === Number(activeSchemeYear);
                  return (
                    <button
                      key={`${scheme.scheme}-${scheme.code}`}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      disabled={isFetching}
                      className={`predicted-questions-page__scheme-tab${
                        isActive ? " predicted-questions-page__scheme-tab--active" : ""
                      }`}
                      onClick={() => handleSchemeSelect(scheme.scheme)}
                      data-testid={`scheme-tab-${scheme.scheme}`}
                    >
                      <strong>{scheme.scheme} Scheme</strong>
                      <span>{scheme.code}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {isFetching ? (
            <div className="predicted-questions-page__switching" role="status" aria-live="polite">
              <Loader size="sm" label={`Loading ${requestedScheme || ""} scheme predicted questions…`} />
            </div>
          ) : null}

          {showPricingBanner ? (
            <section className="predicted-questions-page__pricing-banner" aria-label="Unlock options">
              <div className="predicted-questions-page__pricing-copy">
                <h2>
                  {needsQuestionsUnlock
                    ? `Viewing ${settings?.freeQuestionsCount ?? 5} of ${pack.totalQuestions} Predicted Questions Free`
                    : "Unlock 10-Mark VTU Model Answers for All 40 Questions"}
                </h2>
                <p>
                  {needsQuestionsUnlock
                    ? `Unlock all 40 syllabus-predicted questions (both 2022 & 2025 schemes) for ${formatInr(
                        settings?.questionsOnlyAmount ?? 99,
                      )}, or get all 40 questions with 10-mark answers for ${formatInr(
                        settings?.questionsWithAnswersAmount ?? 249,
                      )}. Pay instantly via Razorpay or UPI QR code.`
                    : `You already have all 40 predicted questions unlocked. Upgrade for ${formatInr(
                        upgradeAnswersAmount,
                      )} to open structured 10-mark model answers for every question.`}
                </p>
                <div
                  className="predicted-questions-page__guarantee"
                  data-testid="predicted-refund-guarantee"
                >
                  <strong>100% Full Refund Guarantee:</strong> If you don&apos;t get{" "}
                  <strong>
                    {guaranteeMarks}+ marks out of {guaranteeTotal}
                  </strong>{" "}
                  from our predicted questions, your <strong>entire amount will be returned within {refundHours} hours</strong>. Refund applies to{" "}
                  <strong>both Questions Only and Questions + 10-Mark Answers</strong>.
                </div>
                {access?.hasPendingQrRequest ? (
                  <p className="predicted-questions-page__pending-qr">
                    You have a pending UPI QR activation request. Our team will enable your access shortly after verifying payment.
                  </p>
                ) : null}
              </div>
              <div className="predicted-questions-page__pricing-actions">
                {needsQuestionsUnlock ? (
                  <button
                    type="button"
                    className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--outline"
                    onClick={() => openUnlock("questions")}
                    data-testid="unlock-questions-only-btn"
                  >
                    Questions Only · {formatInr(settings?.questionsOnlyAmount ?? 99)}
                  </button>
                ) : null}
                {needsAnswersUnlock ? (
                  <button
                    type="button"
                    className="predicted-questions-page__unlock-btn predicted-questions-page__unlock-btn--primary"
                    onClick={() => openUnlock("questions_with_answers")}
                    data-testid="unlock-questions-answers-btn"
                  >
                    {hasQuestionsAccess
                      ? `Unlock 10-Mark Answers · ${formatInr(upgradeAnswersAmount)}`
                      : `Questions + 10-Mark Answers · ${formatInr(
                          settings?.questionsWithAnswersAmount ?? 249,
                        )}`}
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          <AdSenseSlot
            placement="top"
            slotOrder={1}
            contextKey={`predicted-top:${subject.id}:${activeSchemeYear}`}
          />

          {moduleTabs.length > 0 ? (
            <div className="predicted-questions-page__modules" role="tablist" aria-label="Filter by module">
              <button
                type="button"
                role="tab"
                aria-selected={activeModule === "all"}
                className={`predicted-questions-page__module-chip${
                  activeModule === "all" ? " predicted-questions-page__module-chip--active" : ""
                }`}
                onClick={() => setActiveModule("all")}
              >
                All Modules ({questions.length})
              </button>
              {moduleTabs.map(([modNum, count]) => (
                <button
                  key={modNum}
                  type="button"
                  role="tab"
                  aria-selected={String(activeModule) === String(modNum)}
                  className={`predicted-questions-page__module-chip${
                    String(activeModule) === String(modNum)
                      ? " predicted-questions-page__module-chip--active"
                      : ""
                  }`}
                  onClick={() => setActiveModule(String(modNum))}
                >
                  Module {modNum} ({count})
                </button>
              ))}
            </div>
          ) : null}

          <section className="predicted-questions-page__list" aria-label="Predicted questions list">
            {filteredQuestions.map((q, index) => {
              const prob = probabilityLabel(q.probability);
              const showMidAd =
                (index === 4 && filteredQuestions.length > 6) ||
                (index === 19 && filteredQuestions.length > 22);

              const linkState = {
                question: q,
                subjectId: subject.id,
                subjectName,
                schemeYear: activeSchemeYear,
                activeSyllabus: pack.activeSyllabus,
                returnTo: currentReturnUrl,
                returnLabel: "Back to Predicted Questions",
              };

              return (
                <Fragment key={`${q.id}-${q.rank}`}>
                  {q.locked ? (
                    <article
                      className="predicted-q-card predicted-q-card--locked"
                      data-testid={`predicted-question-locked-${q.rank}`}
                    >
                      <div className="predicted-q-card__head">
                        <div className="predicted-q-card__meta">
                          <span className="predicted-q-card__rank">#{q.rank}</span>
                          {q.moduleNumber ? (
                            <span className="predicted-q-card__pill">
                              Module {q.moduleNumber}
                            </span>
                          ) : null}
                          {prob ? (
                            <span className={`predicted-q-card__pill predicted-q-card__pill--${prob.tone}`}>
                              {prob.text}
                            </span>
                          ) : null}
                          {q.occurrenceCount > 0 ? (
                            <span className="predicted-q-card__pill">
                              Appeared {q.occurrenceCount}×
                            </span>
                          ) : null}
                          <span className="predicted-q-card__pill">10 Marks</span>
                        </div>
                        <span className="predicted-q-card__lock-badge">Locked</span>
                      </div>

                      <div className="predicted-q-card__locked-body">
                        <div className="predicted-q-card__blur-lines" aria-hidden="true">
                          <span className="predicted-q-card__blur-line predicted-q-card__blur-line--wide" />
                          <span className="predicted-q-card__blur-line predicted-q-card__blur-line--mid" />
                        </div>
                        <div className="predicted-q-card__locked-cta">
                          <p>
                            Unlock all {pack.totalQuestions} predicted questions to reveal question #{q.rank}, multiple ways it can be asked, and its 10-mark answer.
                          </p>
                          <div className="predicted-q-card__locked-btns">
                            {needsQuestionsUnlock ? (
                              <button
                                type="button"
                                className="predicted-q-card__action predicted-q-card__action--outline"
                                onClick={() => openUnlock("questions")}
                              >
                                Unlock Questions ({formatInr(settings?.questionsOnlyAmount ?? 99)})
                              </button>
                            ) : null}
                            {needsAnswersUnlock ? (
                              <button
                                type="button"
                                className="predicted-q-card__action predicted-q-card__action--primary"
                                onClick={() => openUnlock("questions_with_answers")}
                              >
                                Unlock + 10-Mark Answers ({formatInr(settings?.questionsWithAnswersAmount ?? 249)})
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </article>
                  ) : (
                    <article
                      className="predicted-q-card"
                      data-testid={`predicted-question-card-${q.rank}`}
                    >
                      <div className="predicted-q-card__head">
                        <div className="predicted-q-card__meta">
                          <span className="predicted-q-card__rank">#{q.rank}</span>
                          {q.moduleNumber ? (
                            <span className="predicted-q-card__pill">
                              Module {q.moduleNumber}
                              {q.moduleTitle ? ` · ${q.moduleTitle}` : ""}
                            </span>
                          ) : null}
                          {prob ? (
                            <span className={`predicted-q-card__pill predicted-q-card__pill--${prob.tone}`}>
                              {prob.text}
                            </span>
                          ) : null}
                          {q.occurrenceCount > 0 ? (
                            <span className="predicted-q-card__pill">
                              Appeared {q.occurrenceCount}×
                            </span>
                          ) : null}
                          <span className="predicted-q-card__pill">10 Marks</span>
                          {q.isFreePreview && !hasQuestionsAccess ? (
                            <span className="predicted-q-card__pill predicted-q-card__pill--free">
                              Free Preview
                            </span>
                          ) : null}
                        </div>
                        {q.id ? <BookmarkButton questionId={q.id} /> : null}
                      </div>

                      <div className="predicted-q-card__body">
                        <QuestionText
                          text={q.questionText}
                          content={q.content}
                          marks={q.marks || 10}
                          questionId={q.id}
                          subjectId={subject.id}
                          size="sm"
                          showFigures
                        />
                      </div>

                      {q.reason ? (
                        <p className="predicted-q-card__reason">
                          <strong>Why predicted:</strong> {q.reason}
                        </p>
                      ) : null}

                      <div className="predicted-q-card__actions">
                        <Link
                          to={`${ROUTES.predicted}/${encodeURIComponent(q.id)}/ways${preservedQuery}`}
                          state={linkState}
                          className="predicted-q-card__action predicted-q-card__action--ways"
                          data-testid={`question-ways-link-${q.rank}`}
                        >
                          Multiple ways asked →
                        </Link>

                        <Link
                          to={`${ROUTES.predicted}/${encodeURIComponent(q.id)}/answer${preservedQuery}`}
                          state={linkState}
                          className={`predicted-q-card__action ${
                            q.answerUnlocked
                              ? "predicted-q-card__action--answer"
                              : "predicted-q-card__action--answer-locked"
                          }`}
                          data-testid={`question-answer-link-${q.rank}`}
                        >
                          {q.answerUnlocked ? "10-Mark Answer →" : "10-Mark Answer (Unlock) →"}
                        </Link>

                        {q.occurrenceCount > 0 ? (
                          <Link
                            to={`${ROUTES.questionAppearances}/${encodeURIComponent(q.id)}${preservedQuery}`}
                            state={{
                              question: {
                                id: q.id,
                                subject_id: subject.id,
                                question_text: q.questionText,
                                content: q.content,
                                marks: q.marks,
                                occurrence_count: q.occurrenceCount,
                                topic_name: q.topicName,
                              },
                              returnTo: currentReturnUrl,
                              returnLabel: "Back to Predicted Questions",
                            }}
                            className="predicted-q-card__action predicted-q-card__action--ghost"
                          >
                            Previous appearances ({q.occurrenceCount}×) →
                          </Link>
                        ) : null}
                      </div>
                    </article>
                  )}

                  {showMidAd ? (
                    <AdSenseSlot
                      placement="infeed"
                      slotOrder={index === 4 ? 2 : 3}
                      contextKey={`predicted-mid:${subject.id}:${activeSchemeYear}:${index}`}
                    />
                  ) : null}
                </Fragment>
              );
            })}
          </section>

          <StudentStudyNextBar mode="subject" />

          <AdSenseSlot
            placement="bottom"
            slotOrder={4}
            contextKey={`predicted-bottom:${subject.id}:${activeSchemeYear}`}
          />

          <PredictedQuestionsUnlockModal
            open={unlockModal.open}
            onClose={() => setUnlockModal((prev) => ({ ...prev, open: false }))}
            subject={subject}
            initialTier={unlockModal.tier}
            settings={settings}
            access={access}
            onUnlocked={() => refetch()}
          />
        </>
      )}
    </PageShell>
  );
}
