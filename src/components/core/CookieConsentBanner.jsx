import { Link, useLocation } from "react-router-dom";
import { useCookieConsent } from "../../context/CookieConsentContext";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/CookieConsentBanner.scss";

export default function CookieConsentBanner() {
  const { pathname } = useLocation();
  const {
    hasDecision,
    isPreferencesOpen,
    advertisingAllowed,
    acceptAll,
    rejectOptional,
    openPreferences,
    closePreferences,
  } = useCookieConsent();

  const isPrivateRoute = pathname.startsWith("/admin") || pathname.startsWith("/account") || pathname === "/signin";
  if (isPrivateRoute) return null;

  if (hasDecision && !isPreferencesOpen) {
    return (
      <button type="button" className="privacy-choice-button" onClick={openPreferences}>
        Privacy choices
      </button>
    );
  }

  return (
    <aside className="cookie-consent" aria-label="Cookie and privacy choices">
      <div className="cookie-consent__content">
        <div className="cookie-consent__eyebrow">Your privacy choices</div>
        <h2>Cookies help keep Smart Score useful.</h2>
        <p>
          We use necessary storage to run the site. With your permission, Google and its advertising partners may use cookies or local storage to measure and personalise ads on public study pages. You can change this choice anytime.
        </p>
        <p className="cookie-consent__policy-link"><Link to={ROUTES.privacyPolicy}>Read the Privacy Policy</Link></p>
      </div>
      <div className="cookie-consent__actions">
        <button type="button" className="cookie-consent__accept" onClick={acceptAll}>Allow advertising cookies</button>
        <button type="button" className="cookie-consent__reject" onClick={rejectOptional}>Use necessary only</button>
        {isPreferencesOpen && (
          <button type="button" className="cookie-consent__close" onClick={closePreferences} aria-label="Close privacy choices">×</button>
        )}
      </div>
      {hasDecision && (
        <p className="cookie-consent__status" role="status">
          Current setting: {advertisingAllowed ? "advertising cookies allowed" : "necessary cookies only"}.
        </p>
      )}
    </aside>
  );
}
