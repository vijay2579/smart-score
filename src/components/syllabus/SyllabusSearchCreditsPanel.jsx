
import AppButton from "../core/AppButton";
import CreditPacksUpiBuyer from "./CreditPacksUpiBuyer";

/** Credit balance line + UPI credit-pack purchase for Predict by Syllabus.
 *  Credits are added by an admin after the student submits their UPI UTR. */
export default function SyllabusSearchCreditsPanel({
  balance,
  hasCredits,
  showBuyCredits = false,
  onToggleBuyCredits,
  showBuyOption = true,
}) {
  const creditsLine = hasCredits
    ? `${balance} credit${balance === 1 ? "" : "s"} left · 1 credit per search`
    : "No credits left · buy credits below or upload a new question paper to earn a credit";

  return (
    <>
      <div
        className={`syllabus-search__credits${hasCredits ? "" : " syllabus-search__credits--empty"}`}
      >
        <div className="syllabus-search__credits-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
          </svg>
        </div>
        <p className="syllabus-search__credits-line">{creditsLine}</p>
        {showBuyOption && onToggleBuyCredits ? (
          <AppButton
            type="button"
            variant={showBuyCredits ? "secondary" : "primary"}
            size="sm"
            pill
            className="syllabus-search__buy-btn"
            onClick={onToggleBuyCredits}
            aria-expanded={showBuyCredits}
          >
            {showBuyCredits ? "Hide packs" : hasCredits ? "Buy more credits" : "Buy credits"}
          </AppButton>
        ) : null}
      </div>

      {showBuyCredits ? (
        <div className="syllabus-search__packs">
          <CreditPacksUpiBuyer defaultCredits={1} />
        </div>
      ) : null}
    </>
  );
}
