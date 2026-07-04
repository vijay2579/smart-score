import { useEffect, useMemo, useState } from "react";
import Loader from "../components/core/Loader";
import PageShell from "../components/core/PageShell";
import QuestionCard from "../components/core/QuestionCard";
import SubjectPaywall from "../components/core/SubjectPaywall";
import { useAuth } from "../hooks/useAuth";
import { useRazorpayCreditCheckout } from "../hooks/useRazorpayCreditCheckout";
import useFacetedQuestionFilters from "../hooks/useFacetedQuestionFilters";
import { useQuestionFilterSelections } from "../hooks/useQuestionFilters";
import { useSelectedSubject } from "../hooks/useSelectedSubject";
import { FREE_QUESTION_LIMIT, useSubjectAccess } from "../hooks/useSubjectAccess";
import { useToast } from "../hooks/useToast";
import {
  useGetMySearchCreditsQuery,
  useGetSearchCreditPacksQuery,
  useSearchBySyllabusMutation,
} from "../store/contentApi";
import "../styles/component/SyllabusSearchPage.scss";
import {
  BANNER_ERROR,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CONTENT_CARD,
  EMPTY_STATE,
  FORM_INPUT,
} from "../styles/ui";
import { formatCurrency } from "../utils/currency";

const MAX_CHARS = 4_000;
/** Stable empty list — `?? []` would allocate a new array every render and
 *  re-trigger the pageFilterPool effect in a loop (URL changes, content stuck). */
const EMPTY_QUESTIONS = [];

const AI_NAMES = ["Gemini", "Claude", "Sonnet", "Manus"];

function SyllabusSearchProgress() {
  return (
    <div className="syllabus-search__progress" role="status" aria-live="polite" aria-busy="true">
      <span className="syllabus-search__spinner" aria-hidden="true" />
      <p className="syllabus-search__progress-status">
        <span className="syllabus-search__progress-names">
          {AI_NAMES.map((name, index) => (
            <span key={name}>
              <strong>{name}</strong>
              {index < AI_NAMES.length - 2 ? ", " : index === AI_NAMES.length - 2 ? " & " : ""}
            </span>
          ))}
        </span>{" "}
        are working together to get the best result…
      </p>
    </div>
  );
}

export default function SyllabusSearchPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();
  const { subject } = useSelectedSubject();
  const { hasAccess, isPaidSubject, pricing, isLoading: accessLoading } = useSubjectAccess(subject?.id);
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  const [showBuyCredits, setShowBuyCredits] = useState(false);
  const [searchBySyllabus, { isLoading, error }] = useSearchBySyllabusMutation();
  const { setPageFilterPool, clearAll: clearFilters } = useQuestionFilterSelections();
  const {
    data: credits,
    isLoading: creditsLoading,
    refetch: refetchCredits,
  } = useGetMySearchCreditsQuery(undefined, {
    skip: !profile?.id,
  });
  const { data: packs = [] } = useGetSearchCreditPacksQuery();
  const { buyCreditPack, status: buyStatus, error: buyError, clearError: clearBuyError } = useRazorpayCreditCheckout();

  const profileReady = Boolean(profile?.university_id && profile?.branch_id);
  const questions = result?.questions ?? EMPTY_QUESTIONS;
  const isLocked = isPaidSubject && !hasAccess;
  const balance = credits?.balance ?? 0;
  const includedLimit = credits?.includedLimit ?? 1;
  const creditsPerSubject = credits?.creditsPerSubject ?? 5;
  const isAdmin = Boolean(credits?.isAdmin);
  const hasCredits = isAdmin || balance > 0;
  const openingPayment = buyStatus === "preparing";
  const verifyingPayment = buyStatus === "processing";
  const checkoutBusy = openingPayment || buyStatus === "awaiting_payment" || verifyingPayment;

  useEffect(() => {
    setResult(null);
  }, [subject?.id]);

  const workingQuestions = useMemo(
    () => (isLocked ? questions.slice(0, FREE_QUESTION_LIMIT) : questions),
    [isLocked, questions],
  );

  // Publish search results to the global filter bar only after a search has run.
  // Cleared on subject change, failed search, or leaving the page.
  useEffect(() => {
    if (result) {
      setPageFilterPool(workingQuestions);
      return;
    }
    setPageFilterPool(null);
    clearFilters();
  }, [result, workingQuestions, setPageFilterPool, clearFilters]);

  useEffect(() => {
    return () => {
      setPageFilterPool(null);
      clearFilters();
    };
  }, [setPageFilterPool, clearFilters]);

  const { filteredQuestions } = useFacetedQuestionFilters(workingQuestions);
  const showPaywall = isLocked && questions.length > FREE_QUESTION_LIMIT;
  const canSearch =
    Boolean(subject?.id) && profileReady && text.trim().length > 0 && !isLoading && hasCredits && !creditsLoading;

  async function handleSearch(event) {
    event.preventDefault();
    if (!canSearch) return;

    try {
      const data = await searchBySyllabus({
        subjectId: subject.id,
        text: text.trim(),
      }).unwrap();
      clearFilters();
      setResult(data);
      // Refresh balance from DB (edge function deducts one credit per search).
      await refetchCredits();
    } catch {
      setResult(null);
      await refetchCredits();
    }
  }

  async function handleBuyPack(pack) {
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

  const creditNotice = isAdmin
    ? "Admins have unlimited syllabus searches."
    : `You have ${balance} search credit${balance === 1 ? "" : "s"} left. Each Find questions uses 1 credit. Free accounts start with ${includedLimit} credit${includedLimit === 1 ? "" : "s"}; every subject you unlock adds ${creditsPerSubject} credit${creditsPerSubject === 1 ? "" : "s"}. Buy more below if you need extra.`;

  return (
    <PageShell>
      <form className="syllabus-search" onSubmit={handleSearch}>
        <div className="syllabus-search__intro">
          <h1 className="syllabus-search__title">Syllabus search</h1>
          <p className="syllabus-search__desc">
            Paste the <strong>entire unit description</strong> from your official syllabus (the full unit text, not just
            the unit title or a few topic names). Short or incomplete pastes will not match well. AI extracts topics and
            keywords from that text, then we search only the selected subject in your university and branch.
          </p>
        </div>

        {profile?.id && !creditsLoading && (
          <div className={`syllabus-search__credits${hasCredits ? "" : " syllabus-search__credits--empty"}`}>
            <div className="syllabus-search__credits-copy">
              <p className="syllabus-search__credits-balance">
                {isAdmin ? "Unlimited credits" : `${balance} credit${balance === 1 ? "" : "s"} left`}
              </p>
              <p className="syllabus-search__credits-note">{creditNotice}</p>
            </div>
            {!isAdmin && (
              <button
                type="button"
                className={`${BTN_SECONDARY} syllabus-search__buy-btn`}
                onClick={() => setShowBuyCredits((open) => !open)}
              >
                {showBuyCredits ? "Hide packs" : "Buy credits"}
              </button>
            )}
          </div>
        )}

        {showBuyCredits && !isAdmin && (
          <div className="syllabus-search__packs">
            <p className="syllabus-search__packs-title">Choose a credit pack</p>
            {packs.length === 0 ? (
              <p className="syllabus-search__packs-empty">No credit packs are available yet.</p>
            ) : (
              <div className="syllabus-search__packs-grid">
                {packs.map((pack) => (
                  <button
                    key={pack.id}
                    type="button"
                    className="syllabus-search__pack"
                    disabled={checkoutBusy}
                    onClick={() => handleBuyPack(pack)}
                  >
                    <span className="syllabus-search__pack-credits">{pack.credits} credits</span>
                    <span className="syllabus-search__pack-price">{formatCurrency(pack.amount, pack.currency)}</span>
                  </button>
                ))}
              </div>
            )}
            {(openingPayment || verifyingPayment) && (
              <div className="syllabus-search__checkout-loader" role="status" aria-live="polite">
                <Loader
                  label={openingPayment ? "Opening payment…" : "Confirming payment…"}
                  size="md"
                />
              </div>
            )}
            {buyError && <p className={`${BANNER_ERROR} mt-3`}>{buyError}</p>}
          </div>
        )}

        <label className="syllabus-search__label" htmlFor="syllabus-paste">
          Full unit description from syllabus
        </label>

        {!profileReady || !subject ? (
          <div className="syllabus-search__blocked" role="status" aria-live="polite">
            <span className="syllabus-search__blocked-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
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
                  : "Choose a subject from the subject picker in the bar above to paste a unit description."}
              </p>
            </div>
            <span className="syllabus-search__blocked-arrow" aria-hidden="true">
              ↑
            </span>
          </div>
        ) : !hasCredits ? (
          <div className="syllabus-search__blocked syllabus-search__blocked--credits" role="status">
            <span className="syllabus-search__blocked-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v5" />
                <path d="M12 16h.01" />
              </svg>
            </span>
            <div className="syllabus-search__blocked-copy">
              <p className="syllabus-search__blocked-title">No search credits left</p>
              <p className="syllabus-search__blocked-message">
                Buy a credit pack above to continue searching. Each search uses 1 credit.
              </p>
            </div>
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
              placeholder="Paste the entire unit description from your syllabus here — the full unit text as printed (topics, subtopics, and details). Do not paste only the unit title or a short list of names; incomplete pastes will not work well."
              maxLength={MAX_CHARS}
              className={`${FORM_INPUT} syllabus-search__textarea`}
            />
            <div className="syllabus-search__meta">
              <span>
                {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters
                {" · "}
                Uses 1 credit
              </span>
              <button type="submit" disabled={!canSearch} className={`${BTN_PRIMARY} syllabus-search__submit`}>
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
              {result.message || "No questions matched those topics for this subject."}
            </div>
          ) : filteredQuestions.length === 0 ? (
            <div className={EMPTY_STATE}>No questions match the selected filters.</div>
          ) : (
            <>
              <p className="syllabus-search__count">
                {questions.length} question{questions.length === 1 ? "" : "s"} matched
                {isLocked ? ` · showing ${FREE_QUESTION_LIMIT} free` : ""}
                {result.creditsRemaining != null && !isAdmin
                  ? ` · ${result.creditsRemaining} credit${result.creditsRemaining === 1 ? "" : "s"} left`
                  : ""}
              </p>
              <div className={CONTENT_CARD}>
                {filteredQuestions.map((question, index) => (
                  <QuestionCard key={question.id} question={question} rank={index + 1} />
                ))}
              </div>
            </>
          )}

          {showPaywall && !accessLoading && (
            <SubjectPaywall subject={subject} pricing={pricing} className="mt-4" />
          )}
        </div>
      )}
    </PageShell>
  );
}
