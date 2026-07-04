import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useOnboardingTour } from "../../hooks/useOnboardingTour";
import { isDetailsComplete } from "../../lib/auth";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/TourFloatingButton.scss";

function CompassIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2z" />
    </svg>
  );
}

export default function TourFloatingButton() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { startTour, active } = useOnboardingTour();

  if (!isDetailsComplete(profile) || active) {
    return null;
  }

  function handleClick() {
    if (pathname === ROUTES.dashboard) {
      startTour();
      return;
    }

    navigate(ROUTES.dashboard);
    window.setTimeout(() => startTour(), 450);
  }

  return (
    <button
      type="button"
      className="tour-fab"
      onClick={handleClick}
      aria-label="Take the app tour"
      title="Take tour"
    >
      <CompassIcon className="tour-fab__icon" aria-hidden="true" />
      <span className="tour-fab__label">Tour</span>
    </button>
  );
}
