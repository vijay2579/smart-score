import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import { ROUTES } from "../routes/paths";
import "../styles/component/NotFoundPage.scss";
import "../styles/core/StudentMobileType.scss";

export default function NotFoundPage() {
  const { session } = useAuth();
  const homeTo = session ? ROUTES.dashboard : ROUTES.signIn;
  const homeLabel = session ? "Back to dashboard" : "Back to sign in";

  return (
    <div className="not-found-page app-student-surface">
      <Link to={homeTo} className="not-found-page__brand text-inherit no-underline">
        <SmartScoreLogo markSize={30} />
      </Link>

      <div className="not-found-page__card">
        <p className="not-found-page__code">404</p>
        <h1 className="not-found-page__title">Page not found</h1>
        <p className="not-found-page__body">
          The page you're looking for doesn't exist, or it may have moved.
        </p>
        <Link to={homeTo} className="app-btn app-btn--primary not-found-page__cta">
          {homeLabel}
        </Link>
      </div>
    </div>
  );
}
