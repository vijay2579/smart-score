import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AppButton from "../components/core/AppButton";
import ConfirmDialog from "../components/core/ConfirmDialog";
import PaymentProcessingOverlay from "../components/core/PaymentProcessingOverlay";
import PageShell from "../components/core/PageShell";
import AdSenseSlot from "../components/core/AdSenseSlot";
import StudentStudyNextBar from "../components/core/StudentStudyNextBar";
import StudentFooter from "../components/core/StudentFooter";
import QuestionSetAnalyticsReport from "../components/core/QuestionSetAnalyticsReport";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useAuth } from "../context/AuthContext";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useQuestionFilterSelections } from "../context/QuestionFiltersContext";
import { useRazorpayCreditCheckout } from "../hooks/useRazorpayCreditCheckout";
import { useSelectedSubject } from "../context/SelectedSubjectContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useSubjectAccess } from "../hooks/useSubjectAccess";
import { useToast } from "../context/ToastContext";
import { useSyllabusSearchAlert } from "../context/SyllabusSearchAlertContext";
import { UNIT_SEARCH_TITLE, ROUTES, INSIGHTS_LABEL } from "../routes/paths";
import {
  useGetMySearchCreditsQuery,
  useGetPapersForSubjectQuery,
  useGetSearchCreditPacksQuery,
  useSearchBySyllabusMutation,
} from "../store/contentApi";
import "../styles/component/SyllabusSearchPage.scss";
import "../styles/component/ReportFrameCompact.scss";
import "../styles/component/ReportQuestionList.scss";
import "../styles/core/PageActionFooter.scss";
import {
  BANNER_ERROR,
  EMPTY_STATE,
  FORM_INPUT,
} from "../styles/ui";
import SyllabusSearchCreditsPanel from "../components/syllabus/SyllabusSearchCreditsPanel";
import VtuSyllabusPicker from "../components/syllabus/VtuSyllabusPicker";
import { cutAtBoundary } from "../utils/vtuSyllabusText";
import SyllabusSearchProgress from "../components/syllabus/SyllabusSearchProgress";
import PublicSyllabusSearch from "../components/syllabus/PublicSyllabusSearch";
import { readSyllabusSearchDraft } from "../utils/syllabusSearchDraft";
import { REPORT_SECTION_IDS } from "../utils/reportSectionNav";
import { normalizeSyllabusQueryText } from "../utils/formatSyllabusQueryText";

const MAX_CHARS = 8_000;
const MIN_REPORT_PAPER_COUNT = 4;
const TIMER_TOTAL_SECONDS = 30;
const MIN_RESULT_WAIT_MS = 22_000;
/** Stable empty list — `?? []` would allocate a new array every render and
 *  re-trigger the pageFilterPool effect in a loop (URL changes, content stuck). */
const EMPTY_QUESTIONS = [];

function SyllabusSearchForm({ onBack, initialText = "" }) {
  const navigate = useNavigate();
  const { profile, user } = useAuth();
  const isAdmin = Boolean(profile?.is_admin);
  const { showToast } = useToast();
  const { subject, branchId, universityId } = useSelectedSubject();
  const { data: subjectPapers = [], isLoading: papersLoading, isError: papersError } =
    useGetPapersForSubjectQuery(subject?.id, { skip: !subject?.id });
  const { paymentsEnabled } = usePaywallSettings();
  const {
    hasAccess,
    isPaidSubject,
    pricing,
    isLoading: accessLoading,
  } = useSubjectAccess(subject?.id);
  const [text, setText] = useState(() => initialText.slice(0, MAX_CHARS));
  const [tipEmphasis, setTipEmphasis] = useState(false);
  const [result, setResult] = useState(null);
  const [showPaperRequirement, setShowPaperRequirement] = useState(false);
  const [searching, setSearching] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(TIMER_TOTAL_SECONDS);
  const textareaRef = useRef(null);
  const reportContainerRef = useRef(null);
  const mountedRef = useRef(true);
  const timerRef = useRef(null);
  const { showSubjectMismatch, dismissSubjectMismatch } = useSyllabusSearchAlert();
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  // Global search can deep-link here with a course to open straight away.
  const searchOpenRequest = useLocation().state?.openSyllabusFor ?? null;
  const [syllabusInitialSearch, setSyllabusInitialSearch] = useState(searchOpenRequest?.code ?? "");
  const [showSyllabusPicker, setShowSyllabusPicker] = useState(Boolean(searchOpenRequest));
  const [searchBySyllabus, { isLoading, error }] =
    useSearchBySyllabusMutation();
  const { setPageFilterPool, clearAll: clearFilters, selectedMarks, selectedTopics, selectedTypes, selectedAppearances } =
    useQuestionFilterSelections();
  const {
    data: credits,
    isLoading: creditsLoading,
    refetch: refetchCredits,
  } = useGetMySearchCreditsQuery(undefined, {
    skip: !profile?.id || isAdmin,
  });
  const { data: packs = [] } = useGetSearchCreditPacksQuery(undefined, {
    skip: !user?.id || isAdmin,
  });
  const {
    buyCreditPack,
    status: buyStatus,
    error: buyError,
    clearError: clearBuyError,
  } = useRazorpayCreditCheckout();

  const profileReady = user
    ? Boolean(profile?.university_id && profile?.branch_id)
    : Boolean(universityId && branchId);
  const paperCount = subjectPapers.length;
  const hasEnoughPapers = paperCount >= MIN_REPORT_PAPER_COUNT;
  const subjectLabel = subject?.full_name || subject?.canonical_name;
  const questions = result?.questions ?? EMPTY_QUESTIONS;
  const previewLocked = typeof result?.previewLocked === "boolean"
    ? result.previewLocked
    : paymentsEnabled && isPaidSubject && !hasAccess;
  const balance = credits?.balance ?? 0;
  const hasCredits = balance > 0;
  const reportPaywallEnabled = credits?.reportPaywallEnabled ?? true;
  const reportPriceAmount = credits?.reportPriceAmount ?? 49;
  const creditRequired = reportPaywallEnabled && !isAdmin;
  const busy = isLoading || searching;
  const openingPayment = buyStatus === "preparing";
  const verifyingPayment = buyStatus === "verifying";
  const checkoutBusy =
    openingPayment || buyStatus === "awaiting_payment" || verifyingPayment;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) window.clearInterval(timerRef.current);
      dismissSubjectMismatch();
    };
  }, [dismissSubjectMismatch]);

  const workingQuestions = useMemo(
    () => (previewLocked ? questions.slice(0, 6) : questions),
    [previewLocked, questions],
  );
  const reportQuestions = workingQuestions;

  // Publish search results to the global filter bar only after a search has run.
  // Cleared on subject change, failed search, or leaving the page.
  useEffect(() => {
    if (!result) {
      setPageFilterPool(null);
      clearFilters();
      return;
    }
    setPageFilterPool(workingQuestions);
  }, [result, workingQuestions, setPageFilterPool, clearFilters]);

  useEffect(() => {
    return () => {
      setPageFilterPool(null);
      clearFilters();
    };
  }, [setPageFilterPool, clearFilters]);

  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);
  const hasActiveFilters =
    selectedMarks.length > 0 ||
    selectedTopics.length > 0 ||
    selectedTypes.length > 0 ||
    selectedAppearances.length > 0;
  const visibleQuestions = hasActiveFilters ? filteredQuestions : workingQuestions;
  const showReportSections = Boolean(result && visibleQuestions.length > 0);
  const canSearch =
    Boolean(user?.id) &&
    Boolean(subject?.id) &&
    profileReady &&
    text.trim().length > 0 &&
    !busy &&
    !papersLoading &&
    !papersError &&
    (!creditRequired || hasCredits) &&
    !(creditsLoading && !isAdmin);

  const formReady =
    profileReady &&
    Boolean(subject?.id) &&
    !busy &&
    (!user || !creditRequired || (!creditsLoading && hasCredits));

  useEffect(() => {
    if (!formReady) return;
    const frame = window.requestAnimationFrame(() => {
      setTipEmphasis(true);
      textareaRef.current?.focus({ preventScroll: true });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [subject?.id, formReady]);

  const showTipEmphasis = tipEmphasis && formReady && !text.trim();

  function handlePaste(event) {
    const pasted = event.clipboardData?.getData("text");
    if (!pasted) return;

    event.preventDefault();
    const textarea = event.currentTarget;
    const { selectionStart, selectionEnd } = textarea;
    const nextValue = normalizeSyllabusQueryText(
      `${text.slice(0, selectionStart)}${pasted}${text.slice(selectionEnd)}`,
    ).slice(0, MAX_CHARS);

    setText(nextValue);

    const cursor = Math.min(selectionStart + pasted.length, nextValue.length);
    window.requestAnimationFrame(() => {
      textarea.setSelectionRange(cursor, cursor);
    });
  }

  async function handleSearch(event) {
    event.preventDefault();
    if (!canSearch) return;
    if (!hasEnoughPapers) {
      setShowPaperRequirement(true);
      return;
    }

    dismissSubjectMismatch();
    setResult(null);
    setSearching(true);
    setSecondsLeft(TIMER_TOTAL_SECONDS);
    const startedAt = Date.now();

    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      setSecondsLeft(Math.max(0, TIMER_TOTAL_SECONDS - elapsedSec));
    }, 500);

    try {
      const data = await searchBySyllabus({
        subjectId: subject.id,
        text: text.trim(),
      }).unwrap();

      if (data?.subjectMismatch) {
        if (!mountedRef.current) return;
        setResult(null);
        clearFilters();
        showSubjectMismatch(
          data.message ||
            "These topics do not appear to be from the selected subject. Search credits are valuable — please select the correct subject before searching again.",
        );
        return;
      }

      const remainingWait = MIN_RESULT_WAIT_MS - (Date.now() - startedAt);
      if (remainingWait > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remainingWait));
      }
      if (!mountedRef.current) return;

      clearFilters();
      setResult(data);
      if (data?.reportId) {
        showToast(
          `Your predicted questions are ready! Also saved in ${INSIGHTS_LABEL}.`,
          { duration: 5500 },
        );
      }
    } catch {
      if (mountedRef.current) {
        setResult(null);
        dismissSubjectMismatch();
      }
    } finally {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (mountedRef.current) setSearching(false);
      try {
        await refetchCredits();
      } catch {
        // ignore — search results should still display
      }
    }
  }

  async function handleBuyPack(pack) {
    if (!user?.id) {
      navigate(`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.syllabusSearch)}`);
      return;
    }
    clearBuyError();
    await buyCreditPack(pack, {
      onSuccess: async (result) => {
        setShowBuyCredits(false);
        await refetchCredits();
        const added = Number(result?.creditsAdded ?? 0);
        if (added > 0) {
          showToast(`Added ${added} search credits.`);
        } else {
          showToast("Payment recorded. Refreshing your credit balance…");
        }
      },
    });
  }

  const errorMessage =
    error?.data?.message ||
    error?.message ||
    (error ? "Couldn't analyse that text. Please try again." : null);

  return (
    <PageShell className="syllabus-search-page">
      {onBack ? (
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-500">Predict 8 questions per pasted module (max 40)</p>
          <AppButton type="button" variant="secondary" size="xs" onClick={onBack}>
            Back to public search
          </AppButton>
        </div>
      ) : null}
      {verifyingPayment && (
        <PaymentProcessingOverlay
          label="Confirming your payment…"
          detail="Please wait while we add your search credits. This usually takes a few seconds."
        />
      )}
      <form
        id="syllabus-search-form"
        className="syllabus-search-page__form page-with-action-footer"
        onSubmit={handleSearch}
      >
        <div className="page-with-action-footer__scroll syllabus-search-page__scroll">
          <div className="syllabus-search">
            <h1 className="syllabus-search__title">{UNIT_SEARCH_TITLE}</h1>
            {!user && (
              <p className="my-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
                Predict exam questions from your VTU syllabus in seconds. Each search uses 1 credit and the report is saved to Saved Predictions.
              </p>
            )}

            {!isAdmin && profile?.id && !creditsLoading && reportPaywallEnabled && (
              <SyllabusSearchCreditsPanel
                balance={balance}
                hasCredits={hasCredits}
                paymentsEnabled={reportPaywallEnabled}
                showBuyCredits={showBuyCredits}
                onToggleBuyCredits={() => setShowBuyCredits((open) => !open)}
                packs={packs}
                checkoutBusy={checkoutBusy}
                openingPayment={openingPayment}
                verifyingPayment={verifyingPayment}
                buyError={buyError}
                onBuyPack={handleBuyPack}
              />
            )}

            <div
              className={`syllabus-search__tip${showTipEmphasis ? " syllabus-search__tip--emphasis" : ""}`}
              role="note"
              aria-live={showTipEmphasis ? "polite" : undefined}
            >
              <span className="syllabus-search__tip-badge">Required</span>
              <p className="syllabus-search__tip-text">
                Copy the <strong>full unit, units, module, or modules</strong> from
                your official syllabus — topics, subtopics, and the details you are
                meant to study. The more you paste, the sharper your question
                matches. Chapter titles or short bullet lists alone usually are not
                enough.
              </p>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="syllabus-search__label" htmlFor="syllabus-paste">
                Syllabus content
              </label>
              {subject && (
                <button
                  type="button"
                  onClick={() => setShowSyllabusPicker(true)}
                  aria-label="Load VTU syllabus"
                  className="vtu-syllabus-trigger"
                >
                  Load VTU syllabus
                </button>
              )}
            </div>

            {subject && (
              <div className="syllabus-search__paper-count" role="status" aria-live="polite">
                {papersLoading ? (
                  <p className="syllabus-search__paper-count-line">Loading previous-paper count…</p>
                ) : papersError ? (
                  <p className="syllabus-search__paper-count-line syllabus-search__paper-count-line--error">
                    Couldn’t load the paper count for {subjectLabel}. Please try again shortly.
                  </p>
                ) : (
                  <>
                    <p className="syllabus-search__paper-count-line">
                      {paperCount} completed {paperCount === 1 ? "paper" : "papers"} available for {subjectLabel}.
                    </p>
                    {!hasEnoughPapers && (
                      <p className="syllabus-search__paper-count-message">
                        At least {MIN_REPORT_PAPER_COUNT} previous papers are required to predict questions.
                        This subject has {paperCount} {paperCount === 1 ? "paper" : "papers"} so far. Please refer to{" "}
                        <Link to={ROUTES.browsePaper} className="syllabus-search__paper-count-link">
                          Previous papers
                        </Link>
                        {" "}to review the questions currently available.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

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
                    {!user ? "Choose a subject" : !profileReady ? "Profile incomplete" : "No subject selected"}
                  </p>
                  <p className="syllabus-search__blocked-message">
                    {!user
                      ? "Choose a branch, semester and subject above to browse its syllabus. No account is needed."
                      : !profileReady
                      ? "Open Profile and set your university and branch, then pick a subject from the bar above."
                      : "Choose a subject from the subject picker in the bar above to paste a unit description."}
                  </p>
                </div>
                <span className="syllabus-search__blocked-arrow" aria-hidden="true">
                  ↑
                </span>
              </div>
            ) : user && creditRequired && !hasCredits ? (
              <div
                className="syllabus-search__blocked syllabus-search__blocked--credits"
                role="status"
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
                    No search credits left
                  </p>
                  <p className="syllabus-search__blocked-message">
                    Buy a credit above (₹{reportPriceAmount} per prediction) or upload a new question paper to earn 1 free credit.
                  </p>
                </div>
              </div>
            ) : busy ? (
              <SyllabusSearchProgress secondsLeft={secondsLeft} totalSeconds={TIMER_TOTAL_SECONDS} />
            ) : (
              <>
                <textarea
                  ref={textareaRef}
                  id="syllabus-paste"
                  value={text}
                  onChange={(e) => setText(e.target.value.slice(0, MAX_CHARS))}
                  onPaste={handlePaste}
                  onFocus={() => setTipEmphasis(true)}
                  rows={7}
                  placeholder="Paste full units or modules from your syllabus — topics, subtopics, and details for best matches…"
                  maxLength={MAX_CHARS}
                  className={`${FORM_INPUT} syllabus-search__textarea`}
                />
                <div className="syllabus-search__meta">
                  <span>
                    {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                    {creditRequired ? <>{" · "}1 credit (₹{reportPriceAmount})</> : <>{" · "}Free</>}
                  </span>
                </div>
              </>
            )}
          </div>

          {errorMessage && <p className={`${BANNER_ERROR} mt-4`}>{errorMessage}</p>}

          {!busy && result && (
            <div className="syllabus-search__results mt-4">
              {showReportSections && (
                <div
                  ref={reportContainerRef}
                  className="syllabus-search__report-frame report-with-section-nav report-frame--compact"
                >
                  <div className="report-frame--compact__frame">
                    {result.reportId && (
                      <p className="syllabus-search__saved">
                        Saved to{" "}
                        <Link to={ROUTES.insights} className="syllabus-search__saved-link">
                          {INSIGHTS_LABEL}
                        </Link>
                        {" — "}
                        <Link
                          to={`${ROUTES.insights}/${result.reportId}`}
                          className="syllabus-search__saved-link"
                        >
                          open saved predictions
                        </Link>
                        {result.expiresAt
                          ? ` · available until ${new Date(result.expiresAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`
                          : " · available for 30 days"}
                      </p>
                    )}

                    <QuestionSetAnalyticsReport
                      variant="modules"
                      previewLocked={previewLocked}
                      questions={reportQuestions}
                      aiReport={null}
                      subjectLabel={subject?.full_name || subject?.canonical_name}
                      subjectId={subject?.id}
                      className="report-frame--compact__report"
                    />

                    {previewLocked && !accessLoading && (
                      <div id={REPORT_SECTION_IDS.paywall} className="syllabus-search__report-paywall">
                        <SubjectPaywall
                          subject={subject}
                          pricing={pricing}
                          variant="preview"
                          title={`Unlock all predicted questions for ${subject?.full_name || subject?.canonical_name || "this subject"}`}
                          description="See all module-wise predicted questions for this subject."
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {!showReportSections && (
                <>
                  {questions.length === 0 ? (
                    <div className={EMPTY_STATE}>
                      {result.message ||
                        "No questions matched those topics for this subject."}
                    </div>
                  ) : (
                    <div className={EMPTY_STATE}>
                      No questions match the selected filters.
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <StudentStudyNextBar mode="auto" />
          {showReportSections ? (
            <AdSenseSlot
              placement="bottom"
              slotOrder={2}
              contextKey={`syllabus-bottom:${subject?.id || "none"}:res`}
            />
          ) : null}
          <StudentFooter />
        </div>

        {formReady ? (
          <div className="page-action-footer syllabus-search-page__footer">
            {user ? (
              <AppButton type="submit" disabled={!canSearch} fullWidth className="syllabus-search-page__submit">
                Predict questions
              </AppButton>
            ) : (
              <Link className="app-btn app-btn--primary w-full text-center" to={`${ROUTES.signIn}?next=${encodeURIComponent(ROUTES.syllabusSearch)}`}>
                Sign in to predict questions
              </Link>
            )}
          </div>
        ) : null}
      </form>
      {showSyllabusPicker && subject && (
      <VtuSyllabusPicker
        subject={subject}
        initialSearch={syllabusInitialSearch}
        onClose={() => {
          setShowSyllabusPicker(false);
          setSyllabusInitialSearch("");
        }}
        onPick={(picked, mode) => {
          if (mode === "append") {
            setText((current) => {
              const base = current.trim();
              return cutAtBoundary(base ? `${base}\n\n${picked}` : picked, MAX_CHARS);
            });
            showToast("Added to syllabus box");
            return;
          }
          setText(cutAtBoundary(picked, MAX_CHARS));
          setTipEmphasis(false);
          setShowSyllabusPicker(false);
          setSyllabusInitialSearch("");
        }}
      />
      )}
      {showPaperRequirement && (
        <ConfirmDialog
          title="More previous papers needed"
          message={`At least ${MIN_REPORT_PAPER_COUNT} completed previous papers are required to predict questions for ${subjectLabel}. This subject currently has ${paperCount} ${paperCount === 1 ? "completed paper" : "completed papers"}.`}
          confirmLabel="View Previous papers"
          cancelLabel="Close"
          onCancel={() => setShowPaperRequirement(false)}
          onConfirm={() => {
            setShowPaperRequirement(false);
            navigate(ROUTES.browsePaper);
          }}
        />
      )}
    </PageShell>
  );
}

export default function SyllabusSearchPage() {
  const { user } = useAuth();
  const { subject, selectionReady, setBranchId, setProgramId, setUniversityId, setSemester, setSubject } = useSelectedSubject();
  const [draft] = useState(() => readSyllabusSearchDraft());
  const [publicPreviewRequested, setPublicPreviewRequested] = useState(false);
  const draftAppliedRef = useRef(false);

  useEffect(() => {
    if (!draft || draftAppliedRef.current) return;
    if (!selectionReady && !user?.id) return;
    draftAppliedRef.current = true;
    if (draft.branchId) setBranchId(draft.branchId);
    if (draft.programId) setProgramId(draft.programId);
    if (draft.universityId) setUniversityId(draft.universityId);
    if (draft.semester) setSemester(draft.semester);
    if (draft.subject && draft.subject.id !== subject?.id) {
      setSubject({ id: draft.subject.id, canonical_name: draft.subject.label, full_name: draft.subject.label, semester: draft.semester });
    }
  }, [draft, selectionReady, setBranchId, setProgramId, setSemester, setSubject, setUniversityId, subject?.id, user?.id]);

  if (user?.id && !publicPreviewRequested) {
    return (
      <SyllabusSearchForm
        key={`paid:${user.id}:${subject?.id ?? "none"}`}
        initialText={draft?.text ?? ""}
        onBack={() => setPublicPreviewRequested(true)}
      />
    );
  }

  return <PublicSyllabusSearch onOpenPaid={() => setPublicPreviewRequested(false)} />;
}
