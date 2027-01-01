import { Link } from "react-router-dom";
import { useCookieConsent } from "../../context/CookieConsentContext";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/StudentFooter.scss";

export default function StudentFooter({ className = "" }) {
  const { openPreferences } = useCookieConsent();

  return (
    <footer className={`student-footer${className ? ` ${className}` : ""}`} aria-label="Site links and legal information">
      <nav className="student-footer__links" aria-label="Footer navigation">
        <Link to={ROUTES.about}>About</Link>
        <Link to={ROUTES.contact}>Contact</Link>
        <Link to={ROUTES.terms}>Terms</Link>
        <Link to={ROUTES.privacyPolicy}>Privacy Policy</Link>
        <Link to={ROUTES.refundPolicy}>Refund Policy</Link>
        <button type="button" className="student-footer__privacy-btn" onClick={openPreferences}>
          Privacy choices
        </button>
      </nav>
    </footer>
  );
}
