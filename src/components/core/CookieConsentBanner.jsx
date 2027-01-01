import { Link, useLocation } from "react-router-dom";
import { useCookieConsent } from "../../context/CookieConsentContext";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/CookieConsentBanner.scss";

export default function CookieConsentBanner() {
  const { pathname } = useLocation();
  const {
    hasDecision,
    advertisingAllowed,
    isOpen,
    closePreferences,
    acceptAll,
    rejectOptional,
  } = useCookieConsent();

  const isPrivateRoute = pathname.startsWith("/admin") || pathname.startsWith("/account") || pathname === "/signin";
  if (isPrivateRoute || (hasDecision && !isOpen)) return null;

  return (
    <aside className="cookie-consent" role="dialog" aria-label="Cookie and privacy choices">
      <div className="cookie-consent__content">
        <div className="cookie-consent__heading-row">
          <span className="cookie-consent__icon" aria-hidden="true">✓</span>
          <div>
            <div className="cookie-consent__eyebrow">Privacy settings</div>
            <h2>Choose how Smart Score uses cookies.</h2>
          </div>
        </div>
        <p>
          Necessary storage keeps the site working. Optional advertising cookies help Google and its partners measure and personalise ads on public study pages.
        </p>
        {hasDecision ? (
          <p className="cookie-consent__status">
            Current choice: <strong>{advertisingAllowed ? "Advertising allowed" : "Necessary cookies only"}</strong>.
          </p>
        ) : null}
        <p className="cookie-consent__policy-link"><Link to={ROUTES.privacyPolicy}>Read the Privacy Policy</Link></p>
      </div>
      <div className="cookie-consent__actions">
        <button type="button" className="cookie-consent__accept" onClick={acceptAll}>Allow advertising</button>
        <button type="button" className="cookie-consent__reject" onClick={rejectOptional}>Necessary only</button>
        {hasDecision ? (
          <button type="button" className="cookie-consent__close" onClick={closePreferences} aria-label="Close privacy choices">
            Close
          </button>
        ) : null}
      </div>
    </aside>
  );
}
