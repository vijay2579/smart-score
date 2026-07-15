import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import { BANNER_ERROR } from "../../styles/ui";
import { formatCurrency } from "../../utils/currency";

export default function SyllabusSearchCreditsPanel({
  balance,
  hasCredits,
  paymentsEnabled = true,
  showBuyCredits,
  onToggleBuyCredits,
  packs,
  checkoutBusy,
  openingPayment,
  verifyingPayment,
  buyError,
  onBuyPack,
}) {
  const creditsLine = hasCredits
    ? `${balance} credit${balance === 1 ? "" : "s"} left · 1 credit per search`
    : "No credits left · buy a pack to continue";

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
        {paymentsEnabled && (
          <AppButton
            type="button"
            variant={showBuyCredits ? "secondary" : "primary"}
            size="sm"
            pill
            className="syllabus-search__buy-btn"
            onClick={onToggleBuyCredits}
            aria-expanded={showBuyCredits}
          >
            {showBuyCredits
              ? "Hide packs"
              : hasCredits
                ? "Buy more credits"
                : "Buy credits"}
          </AppButton>
        )}
      </div>

      {paymentsEnabled && showBuyCredits && (
        <div className="syllabus-search__packs">
          <p className="syllabus-search__packs-title">Pick a pack</p>
          {packs.length === 0 ? (
            <p className="syllabus-search__packs-empty">
              No credit packs are available yet.
            </p>
          ) : (
            <div className="syllabus-search__packs-grid">
              {packs.map((pack) => (
                <AppButton
                  key={pack.id}
                  type="button"
                  variant="outline"
                  className="syllabus-search__pack"
                  disabled={checkoutBusy}
                  onClick={() => onBuyPack(pack)}
                >
                  <span className="syllabus-search__pack-credits">
                    {pack.credits} credits
                  </span>
                  <span className="syllabus-search__pack-price">
                    {formatCurrency(pack.amount, pack.currency)}
                  </span>
                </AppButton>
              ))}
            </div>
          )}
          {(openingPayment || verifyingPayment) && (
            <div
              className="syllabus-search__checkout-loader"
              role="status"
              aria-live="polite"
            >
              <Loader
                label={
                  openingPayment ? "Opening payment…" : "Confirming payment…"
                }
                size="md"
              />
            </div>
          )}
          {buyError && <p className={`${BANNER_ERROR} mt-3`}>{buyError}</p>}
        </div>
      )}
    </>
  );
}
