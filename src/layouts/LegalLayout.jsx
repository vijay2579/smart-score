import { Link, Outlet } from "react-router-dom";
import { useCookieConsent } from "../context/CookieConsentContext";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import { ROUTES } from "../routes/paths";
import "../styles/component/LegalLayout.scss";
import "../styles/core/StudentMobileType.scss";

const LEGAL_LINKS = [
  { to: ROUTES.about, label: "About" },
  { to: ROUTES.contact, label: "Contact" },
  { to: ROUTES.privacyPolicy, label: "Privacy Policy" },
  { to: ROUTES.terms, label: "Terms of Service" },
  { to: ROUTES.refundPolicy, label: "Refund Policy" },
];

// Public shell for /privacy-policy, /terms, /refund-policy — mounted
// outside GuestRoute/ProtectedRoute in App.jsx so these render for
// signed-out visitors (required for Razorpay/legal visibility) and
// signed-in students alike.
export default function LegalLayout() {
  const { openPreferences } = useCookieConsent();
  const backTo = ROUTES.dashboard;
  const backLabel = "Back to Smart Score";

  return (
    <div className="legal-layout">
      <header className="legal-layout__header">
        <Link to={backTo} className="legal-layout__brand text-inherit no-underline">
          <SmartScoreLogo markSize={28} />
        </Link>
        <Link to={backTo} className="legal-layout__back">
          ← {backLabel}
        </Link>
      </header>

      <main className="legal-layout__main app-student-surface">
        <Outlet />
      </main>

      <footer className="legal-layout__footer">
        <nav className="legal-layout__footer-links" aria-label="Legal pages">
          {LEGAL_LINKS.map((link) => (
            <Link key={link.to} to={link.to} className="legal-layout__footer-link">
              {link.label}
            </Link>
          ))}
          <button
            type="button"
            className="legal-layout__footer-link"
            style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }}
            onClick={openPreferences}
          >
            Privacy choices
          </button>
        </nav>
      </footer>
    </div>
  );
}
