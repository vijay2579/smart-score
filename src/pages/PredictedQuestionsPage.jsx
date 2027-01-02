import CreditPacksUpiBuyer from "../components/syllabus/CreditPacksUpiBuyer";
import { PREDICTED_ANSWERS_VISIBLE } from "../utils/predictedFeatures";
import { Fragment, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import AdSenseSlot from "../components/core/AdSenseSlot";
import BookmarkButton from "../components/core/BookmarkButton";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionText from "../components/core/QuestionText";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import PredictedQuestionsUnlockModal from "../components/predicted/PredictedQuestionsUnlockModal";
import { useAuth } from "../context/AuthContext";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { useToast } from "../context/ToastContext";
import { ROUTES } from "../routes/paths";
import {
  useGetMySearchCreditsQuery,
  useGetPredictedQuestionsPackQuery,
  useUnlockPredictedQuestionsWithCreditMutation,
} from "../store/contentApi";
import { EMPTY_STATE } from "../styles/ui";
import { subjectDisplayName } from "../utils/subjectDisplay";
import "../styles/component/PredictedQuestionsPage.scss";

function formatInr(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return `₹${Number.isInteger(num) ? num : num.toFixed(2)}`;
}

function buildPreservedQuery(searchParams, schemeYear, selection = {}) {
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

function ShieldCheckIcon({ size = 18 }) {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function AlertCircleIcon({ size = 20 }) {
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
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export default function PredictedQuestionsPage() {
  const { user, profile } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { branchId, semester, subject } = useSelectedSubject();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: creditInfo, refetch: refetchCredits } = useGetMySearchCreditsQuery(undefined, {
    skip: !user?.id || isAdmin,
  });
  const [unlockWithCredit, { isLoading: isUnlockingCredit }] =
    useUnlockPredictedQuestionsWithCreditMutation();
  const creditBalance = Number(creditInfo?.balance ?? 0);
  const [showBuyCredits, setShowBuyCredits] = useState(false);

  const urlSchemeParam = Number(searchParams.get("scheme") || 0);
  const requestedScheme = urlSchemeParam === 2022 || urlSchemeParam === 2025 ? urlSchemeParam : null;
  // Gemini 4 predictions are shown by default (server falls back to Gemini 3.1
  // until a subject's Gemini 4 pack exists).
  const requestedModel = "v4";

  const [activeModule, setActiveModule] = useState("all");
  const [moduleScopeKey, setModuleScopeKey] = useState("");
  const [unlockModal, setUnlockModal] = useState({ open: false, tier: "questions_with_answers" });

  const {
    data: rawPack,
    isFetching,
    isError,
    error,
    refetch,
  } = useGetPredictedQuestionsPackQuery(
    { subjectId: subject?.id, schemeYear: requestedScheme, model: requestedModel },
    { skip: !subject?.id },
  );

  // Never render a pack that belongs to a previously selected subject while the
  // new subject's pack is loading, otherwise the old questions appear under the
  // new subject title until the fetch finishes.
  const rawPackSubjectId = rawPack?.subject?.id ?? null;
  const pack = useMemo(
    () =>
      rawPack &&
      (!rawPackSubjectId || !subject?.id || rawPackSubjectId === subject.id) &&
      (!rawPack.requestedModel || rawPack.requestedModel === requestedModel)
        ? rawPack
        : null,
    [rawPack, rawPackSubjectId, subject?.id, requestedModel],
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
    () => {
      const raw = Array.isArray(pack?.questions) ? pack.questions : [];
      return [...raw].sort((a, b) => {
        const modA = Number(a.moduleNumber || 0);
        const modB = Number(b.moduleNumber || 0);
        return (
          (modA === 0 ? 1 : 0) - (modB === 0 ? 1 : 0) ||
          modA - modB ||
          Number(b.occurrenceCount || 0) - Number(a.occurrenceCount || 0) ||
          Number(a.rank || 0) - Number(b.rank || 0)
        );
      });
    },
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

  const unlockedQuestions = useMemo(
    () => filteredQuestions.filter((q) => !q.locked),
    [filteredQuestions],
  );

  const lockedQuestions = useMemo(
    () => filteredQuestions.filter((q) => q.locked),
    [filteredQuestions],
  );

  const lockedModuleBreakdown = useMemo(() => {
    const counts = new Map();
    for (const q of lockedQuestions) {
      const mod = Number(q.moduleNumber || 0);
      if (mod >= 1 && mod <= 5) {
        counts.set(mod, (counts.get(mod) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => a[0] - b[0]);
  }, [lockedQuestions]);

  const activeSchemeYear = pack?.activeSchemeYear || requestedScheme || 0;
  const preservedQuery = buildPreservedQuery(searchParams, activeSchemeYear, {
    branchId,
    semester,
    subjectId: subject?.id,
  });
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
  const needsAnswersUnlock =
    PREDICTED_ANSWERS_VISIBLE && Boolean(settings?.answersPaywallEnabled && !hasAnswersAccess);
  const guaranteeMarks = Number(settings?.refundGuaranteeMarks ?? 110);
  const guaranteeTotal = Number(settings?.refundGuaranteeTotalMarks ?? 200);
  const refundHours = Number(settings?.refundWindowHours ?? 24);
  const refundGuaranteeVisible = settings?.refundGuaranteeVisible !== false;
  const freeCount = Number(settings?.freeQuestionsCount ?? 5);
  const questionsOnlyAmount = Number(settings?.questionsOnlyAmount ?? 99);
  const fullBundleAmount = Number(settings?.questionsWithAnswersAmount ?? 249);

  const upgradeAnswersAmount =
    hasQuestionsAccess && !hasAnswersAccess && access?.activeTier === "questions"
      ? Math.max(0, fullBundleAmount - questionsOnlyAmount)
      : fullBundleAmount;

  return (
    <PageShell className="predicted-questions-page">
      {isError ? (
        <div className="predicted-questions-page__state predicted-questions-page__state--error" role="alert">
          <strong>We couldn&apos;t load Predicted Questions right now.</strong>
          <p>{error?.message || "Please try again in a moment."}</p>
          <button type="button" className="predicted-questions-page__retry-btn" onClick={refetch}>
            Try again
          </button>
        </div>
      ) : !pack ? (
        <div className="predicted-questions-page__state" role="status" aria-live="polite">
          <Loader size="md" label={`Preparing 40 syllabus-based predicted questions for ${subjectName}…`} />
          <p className="predicted-questions-page__state-hint">
            Matching official VTU syllabus modules with past exam papers. First generation takes a few seconds.
          </p>
        </div>
      ) : !pack.eligible ? (
        <section className="predicted-questions-page__ineligible">
          <p className="predicted-questions-page__eyebrow">Predicted Questions</p>
          <h1 className="predicted-questions-page__title">{subjectName}</h1>
          <div
            className="predicted-questions-page__ineligible-callout"
            role="status"
            data-testid="predicted-ineligible-callout"
          >
            <div className="predicted-questions-page__ineligible-icon">
              <AlertCircleIcon size={20} />
            </div>
            <div className="predicted-questions-page__ineligible-body">
              <p className="predicted-questions-page__ineligible-heading">
                Not enough past exam papers yet
              </p>
              <p className="predicted-questions-page__ineligible-msg">
                {pack?.ineligibleReason ? (
                  pack.ineligibleReason
                ) : (
                  <>
                    Predicted Questions require{" "}
                    <strong>at least {pack?.minCompletedPapers ?? 4} completed past papers</strong>{" "}
                    (<strong>{pack?.completedPaperCount ?? 0} available so far</strong>).
                  </>
                )}
              </p>
              <div className="predicted-questions-page__ineligible-meta">
                <span className="predicted-questions-page__ineligible-pill">
                  Available papers:{" "}
                  <strong>
                    {pack?.completedPaperCount ?? 0} / {pack?.minCompletedPapers ?? 4} required
                  </strong>
                </span>
                <div
                  className="predicted-questions-page__ineligible-bar"
                  aria-hidden="true"
                >
                  <span
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          ((Number(pack?.completedPaperCount ?? 0) || 0) /
                            Math.max(1, Number(pack?.minCompletedPapers ?? 4) || 4)) *
                            100,
                        ),
                      )}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
          <div className="predicted-questions-page__ineligible-links">
            <Link to={`${ROUTES.mostAppeared}${preservedQuery}`} className="predicted-questions-page__action-btn">
              Browse Top Questions →
            </Link>
          </div>
          <StudentStudyNextBar mode="subject" />
        </section>
      ) : (
        <>
          <header className="predicted-questions-page__hero">
            <div className="predicted-questions-page__hero-top">
              <div className="predicted-questions-page__hero-main">
                <p className="predicted-questions-page__eyebrow">Syllabus Prediction · Top 40</p>
                <h1 className="predicted-questions-page__title">{subjectName}</h1>
              </div>

              {availableSchemes.length > 0 ? (
                <div
                  className="predicted-questions-page__scheme-switch"
                  role="tablist"
                  aria-label="VTU Syllabus Scheme Switcher"
                >
                  {availableSchemes.map((scheme) => {
                    const isActive = Number(scheme.scheme) === Number(activeSchemeYear);
                    return (
                      <button
                        key={`${scheme.scheme}-${scheme.code}`}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        disabled={isFetching}
                        className={`predicted-questions-page__scheme-pill${
                          isActive ? " predicted-questions-page__scheme-pill--active" : ""
                        }`}
                        onClick={() => handleSchemeSelect(scheme.scheme)}
                        data-testid={`scheme-tab-${scheme.scheme}`}
                      >
                        <strong>{scheme.scheme}</strong>
                        <span>{scheme.code}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="predicted-questions-page__hero-stats">
              <span className="predicted-questions-page__stat-chip">
                <strong>{pack.totalQuestions}</strong> Questions
              </span>
              <span className="predicted-questions-page__stat-chip">
                <strong>{pack.completedPaperCount}</strong> Past Papers
              </span>
              {hasAnswersAccess && hasQuestionsAccess ? (
                <span className="predicted-questions-page__stat-chip predicted-questions-page__stat-chip--success">
                  Full Access · Questions and Answers
                </span>
              ) : hasQuestionsAccess ? (
                <span className="predicted-questions-page__stat-chip predicted-questions-page__stat-chip--success">
                  All 40 Questions Unlocked
                </span>
              ) : (
                <span className="predicted-questions-page__stat-chip predicted-questions-page__stat-chip--amber">
                  {freeCount} Free Preview · {Math.max(0, pack.totalQuestions - freeCount)} Locked
                </span>
              )}
              <button
                type="button"
                className="predicted-questions-page__mini-btn predicted-questions-page__mini-btn--outline"
                data-testid="share-predicted-questions-btn"
                onClick={async () => {
                  const shareUrl = `${window.location.origin}${ROUTES.predicted}${preservedQuery}`;
                  const shareTitle = `${subjectName} · ${pack.totalQuestions} Predicted Questions`;
                  try {
                    if (navigator.share) {
                      await navigator.share({
                        title: shareTitle,
                        text: `Preview ${freeCount} predicted exam questions for ${subjectName} on Smart Score`,
                        url: shareUrl,
                      });
                      return;
                    }
                  } catch {
                    // Fall back to clipboard copy when share sheet is dismissed or unsupported.
                  }
                  try {
                    await navigator.clipboard.writeText(shareUrl);
                    showToast(`Share link copied! Anyone with the link can preview ${freeCount} questions.`);
                  } catch {
                    showToast(shareUrl);
                  }
                }}
              >
                Share Link ({freeCount} Qs Preview)
              </button>
            </div>

            {refundGuaranteeVisible && (needsQuestionsUnlock || needsAnswersUnlock) ? (
              <div className="predicted-questions-page__guarantee-strip" data-testid="predicted-refund-guarantee">
                <div className="predicted-questions-page__guarantee-text">
                  <span className="predicted-questions-page__guarantee-icon">
                    <ShieldCheckIcon size={16} />
                  </span>
                  <span>
                    <strong>100% Full Refund Guarantee:</strong> Score under{" "}
                    <strong>
                      {guaranteeMarks}+ / {guaranteeTotal} marks
                    </strong>{" "}
                    from these predicted questions &amp; get your entire amount back within{" "}
                    <strong>{refundHours} hours</strong>
                    {PREDICTED_ANSWERS_VISIBLE ? " (both plans)." : "."}
                  </span>
                </div>
                <div className="predicted-questions-page__guarantee-cta">
                  {needsQuestionsUnlock ? (
                    <button
                      type="button"
                      className="predicted-questions-page__mini-btn predicted-questions-page__mini-btn--outline"
                      onClick={() => openUnlock("questions")}
                      data-testid="unlock-questions-only-btn"
                    >
                      Questions · {formatInr(questionsOnlyAmount)}
                    </button>
                  ) : null}
                  {needsAnswersUnlock ? (
                    <button
                      type="button"
                      className="predicted-questions-page__mini-btn predicted-questions-page__mini-btn--primary"
                      onClick={() => openUnlock("questions_with_answers")}
                      data-testid="unlock-questions-answers-btn"
                    >
                      {hasQuestionsAccess
                        ? `Add Answers · ${formatInr(upgradeAnswersAmount)}`
                        : `Questions and Answers · ${formatInr(fullBundleAmount)}`}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {access?.hasPendingQrRequest ? (
              <p className="predicted-questions-page__pending-qr">
                UPI QR activation request pending — our team will enable your access shortly after verifying payment.
              </p>
            ) : null}
          </header>

          {isFetching ? (
            <div className="predicted-questions-page__switching" role="status" aria-live="polite">
              <Loader size="sm" label={`Loading ${requestedScheme || ""} scheme predicted questions…`} />
            </div>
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
                All ({questions.length})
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
            {unlockedQuestions.map((q, index) => {
              const showMidAd =
                (index === 4 && (unlockedQuestions.length > 6 || lockedQuestions.length > 0)) ||
                (index === 19 && unlockedQuestions.length > 22);

              const waysLabelCount = Math.max(q.waysCount || 0, q.occurrenceCount || 0);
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
                  <article
                    className="predicted-q-card"
                    data-testid={`predicted-question-card-${q.rank}`}
                  >
                    <div className="predicted-q-card__head">
                      <div className="predicted-q-card__meta">
                        <span className="predicted-q-card__rank">#{q.rank}</span>
                        {q.moduleNumber ? (
                          <span className="predicted-q-card__pill">Module {q.moduleNumber}</span>
                        ) : null}
                        {q.occurrenceCount > 0 ? (
                          <span className="predicted-q-card__pill predicted-q-card__pill--blue">
                            Asked {q.occurrenceCount}×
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

                    {needsAnswersUnlock ? (
                      <div
                        className="predicted-q-card__answer-blur"
                        data-testid={`predicted-answer-blur-${q.rank}`}
                      >
                        <div className="predicted-q-card__answer-blur-head">
                          <span>10-Mark VTU Model Answer</span>
                          <span className="predicted-q-card__answer-blur-tag">Locked Preview</span>
                        </div>
                        <div className="predicted-q-card__answer-blur-wrap">
                          <div className="predicted-q-card__answer-blur-mock" aria-hidden="true">
                            <p className="predicted-q-card__mock-heading">
                              1. Definition &amp; VTU Mark Allocation (2 + 5 + 2 + 1 = 10 Marks)
                            </p>
                            <p className="predicted-q-card__mock-line">
                              Clear technical definition followed by step-by-step architecture, key properties, and labelled diagram expected in VTU university evaluation.
                            </p>
                            <p className="predicted-q-card__mock-line predicted-q-card__mock-line--short">
                              Includes worked example, comparison table, and examiner tips for scoring 9–10 marks.
                            </p>
                          </div>
                          <div className="predicted-q-card__answer-blur-overlay">
                            <button
                              type="button"
                              className="predicted-q-card__answer-unlock-pill"
                              onClick={() => openUnlock("questions_with_answers")}
                            >
                              <LockIcon size={14} />
                              <span>
                                Unlock Answer · {formatInr(upgradeAnswersAmount)}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="predicted-q-card__actions">
                      <Link
                        to={`${ROUTES.predicted}/${encodeURIComponent(q.id)}/ways${preservedQuery}`}
                        state={linkState}
                        className="predicted-q-card__action predicted-q-card__action--ways"
                        data-testid={`question-ways-link-${q.rank}`}
                      >
                        Ways asked in past exams{waysLabelCount > 0 ? ` (${waysLabelCount}×)` : ""} →
                      </Link>

                      {PREDICTED_ANSWERS_VISIBLE ? (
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
                        {q.answerUnlocked ? "Read 10-Mark Answer →" : "View 10-Mark Answer →"}
                      </Link>
                      ) : null}
                    </div>
                  </article>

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

            {lockedQuestions.length > 0 ? (
              <section
                className="predicted-locked-section"
                aria-label="Locked predicted questions"
                data-testid="predicted-locked-section"
              >
                <div className="predicted-locked-section__icon-wrap">
                  <LockIcon size={28} />
                </div>

                <h2 className="predicted-locked-section__title">
                  {activeModule === "all"
                    ? `${lockedQuestions.length} More Predicted Questions Locked`
                    : `${lockedQuestions.length} Predicted Questions in Module ${activeModule} Locked`}
                </h2>

                <p className="predicted-locked-section__sub">
                  {activeModule === "all"
                    ? `You've seen the ${unlockedQuestions.length} free preview questions. Unlock the remaining ${lockedQuestions.length} syllabus-predicted questions across all modules (both 2022 & 2025 schemes).`
                    : `Unlock the full ${pack.totalQuestions}-question syllabus list to view all Module ${activeModule} predicted questions, their past exam wordings${PREDICTED_ANSWERS_VISIBLE ? ", and 10-mark model answers" : ""}.`}
                </p>

                {lockedModuleBreakdown.length > 0 ? (
                  <div className="predicted-locked-section__modules" aria-label="Locked questions by module">
                    {lockedModuleBreakdown.map(([modNum, count]) => (
                      <span key={modNum} className="predicted-locked-section__mod-pill">
                        <LockIcon size={12} />
                        Module {modNum} · {count} locked
                      </span>
                    ))}
                  </div>
                ) : null}

                <div className="predicted-locked-section__plans">
                  {needsQuestionsUnlock ? (
                    <div className="predicted-locked-section__plan predicted-locked-section__plan--featured">
                      <div className="predicted-locked-section__plan-top">
                        <span className="predicted-locked-section__plan-name">
                          Unlock with 1 Credit
                          <span className="predicted-locked-section__best-tag">1 Subject</span>
                        </span>
                        <strong className="predicted-locked-section__plan-price">
                          1 Credit
                        </strong>
                      </div>
                      <p className="predicted-locked-section__plan-desc">
                        {!user?.id
                          ? "Sign in to unlock this subject with 1 credit — upload a new question paper to earn 1 free credit, or pay."
                          : creditBalance >= 1
                            ? `You have ${creditBalance} ${creditBalance === 1 ? "credit" : "credits"} available. Use 1 credit to unlock all ${pack.totalQuestions} predicted questions for this subject.`
                            : "You have 0 credits left. Buy credits via UPI, upload a new VTU question paper to earn 1 free credit, or unlock via payment."}
                      </p>
                      {!user?.id ? (
                        <button
                          type="button"
                          className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--primary"
                          onClick={() =>
                            navigate(
                              `${ROUTES.signIn}?next=${encodeURIComponent(`${ROUTES.predicted}${preservedQuery}`)}`,
                            )
                          }
                          data-testid="locked-section-signin-credit-btn"
                        >
                          Sign in to Unlock with Credit
                        </button>
                      ) : creditBalance >= 1 ? (
                        <button
                          type="button"
                          disabled={isUnlockingCredit}
                          className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--primary"
                          onClick={async () => {
                            try {
                              await unlockWithCredit({ subjectId: subject.id }).unwrap();
                              await Promise.all([refetch(), refetchCredits()]);
                              showToast(`Unlocked all ${pack.totalQuestions} predicted questions for ${subjectName}!`);
                            } catch (err) {
                              showToast(
                                err?.data?.message || err?.message || "Could not unlock with credit.",
                                { type: "error" },
                              );
                            }
                          }}
                          data-testid="locked-section-unlock-credit-btn"
                        >
                          {isUnlockingCredit
                            ? "Unlocking…"
                            : `Use 1 Credit (${creditBalance} left)`}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--primary"
                            onClick={() => setShowBuyCredits((open) => !open)}
                            aria-expanded={showBuyCredits}
                            data-testid="locked-section-buy-credits-btn"
                          >
                            {showBuyCredits ? "Hide Credit Packs" : "Buy Credits (UPI)"}
                          </button>
                          <button
                            type="button"
                            className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--outline"
                            onClick={() =>
                              window.dispatchEvent(new CustomEvent("smart-score:open-paper-upload"))
                            }
                            data-testid="locked-section-upload-paper-btn"
                          >
                            Upload New Paper (Earn 1 Free Credit)
                          </button>
                        </>
                      )}
                    </div>
                  ) : null}

                  {needsQuestionsUnlock && user?.id && creditBalance < 1 && showBuyCredits ? (
                    <div className="predicted-locked-section__plan">
                      <CreditPacksUpiBuyer
                        defaultCredits={1}
                        onSubmitted={async () => {
                          setShowBuyCredits(false);
                          await refetchCredits();
                        }}
                      />
                    </div>
                  ) : null}

                  {needsQuestionsUnlock ? (
                    <div className="predicted-locked-section__plan">
                      <div className="predicted-locked-section__plan-top">
                        <span className="predicted-locked-section__plan-name">Questions Only</span>
                        <strong className="predicted-locked-section__plan-price">
                          {formatInr(questionsOnlyAmount)}
                        </strong>
                      </div>
                      <p className="predicted-locked-section__plan-desc">
                        All {pack.totalQuestions} predicted questions + past exam wordings (2022 &amp; 2025 schemes).
                      </p>
                      <button
                        type="button"
                        className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--outline"
                        onClick={() => openUnlock("questions")}
                        data-testid="locked-section-unlock-questions-btn"
                      >
                        Unlock Questions · {formatInr(questionsOnlyAmount)}
                      </button>
                    </div>
                  ) : null}

                  {needsAnswersUnlock ? (
                    <div className="predicted-locked-section__plan predicted-locked-section__plan--featured">
                      <div className="predicted-locked-section__plan-top">
                        <span className="predicted-locked-section__plan-name">
                          Questions and Answers
                          <span className="predicted-locked-section__best-tag">Best Value</span>
                        </span>
                        <strong className="predicted-locked-section__plan-price">
                          {formatInr(upgradeAnswersAmount)}
                        </strong>
                      </div>
                      <p className="predicted-locked-section__plan-desc">
                        All {pack.totalQuestions} predicted questions + full structured 10-mark VTU model answers.
                      </p>
                      <button
                        type="button"
                        className="predicted-locked-section__plan-btn predicted-locked-section__plan-btn--primary"
                        onClick={() => openUnlock("questions_with_answers")}
                        data-testid="locked-section-unlock-answers-btn"
                      >
                        Unlock Questions and Answers · {formatInr(upgradeAnswersAmount)}
                      </button>
                    </div>
                  ) : null}
                </div>

                {refundGuaranteeVisible ? (
                  <div className="predicted-locked-section__guarantee">
                    <ShieldCheckIcon size={16} />
                    <span>
                      <strong>100% Refund Guarantee:</strong> If you don&apos;t get{" "}
                      <strong>
                        {guaranteeMarks}+ marks out of {guaranteeTotal}
                      </strong>
                      , your entire amount is returned within <strong>{refundHours} hours</strong>. Pay via Razorpay or UPI QR.
                    </span>
                  </div>
                ) : null}
              </section>
            ) : null}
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
