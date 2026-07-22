import { Link, Outlet } from "react-router-dom";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import LegalLinkButton from "../components/legal/LegalLinkButton";
import { ROUTES } from "../routes/paths";
import "../styles/core/SmartScoreLogo.scss";
import "../styles/component/AuthLayout.scss";
import "../styles/core/StudentMobileType.scss";

export default function AuthLayout() {
  return (
    <div className="auth-shell app-student-surface">
      <div className="auth-shell__atmosphere" aria-hidden="true" />

      <div className="auth-shell__frame">
        <article className="auth-tile">
          <header className="auth-tile__intro">
            <div className="auth-tile__top">
              <Link to={ROUTES.signIn} className="auth-tile__brand" aria-label="Smart Score">
                <SmartScoreLogo markSize={28} className="auth-tile__logo" />
              </Link>
              <p className="auth-tile__badge">Exam prep</p>
            </div>
            <h1 className="auth-tile__title">Score more with focused past-paper prep</h1>
            <p className="auth-tile__lead">
              See which questions repeat, revise the high-yield topics first, and walk into exams better prepared.
            </p>
          </header>

          <div className="auth-tile__body">
            <Outlet />
          </div>

          <footer className="auth-tile__foot">
            By continuing you agree to our{" "}
            <LegalLinkButton doc="terms">Terms</LegalLinkButton>,{" "}
            <LegalLinkButton doc="privacy">Privacy Policy</LegalLinkButton>, and{" "}
            <LegalLinkButton doc="refund">Refund Policy</LegalLinkButton>.
          </footer>
        </article>
      </div>
    </div>
  );
}
