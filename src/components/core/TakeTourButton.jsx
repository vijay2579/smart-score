import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useOnboardingTour } from "../../context/OnboardingTourContext";
import { isDetailsComplete } from "../../lib/auth";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/TakeTourButton.scss";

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

export default function TakeTourButton({ variant = "inline", className = "", onSelect }) {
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
    } else {
      navigate(ROUTES.dashboard);
      window.setTimeout(() => startTour(), 450);
    }
    onSelect?.();
  }

  if (variant === "menu") {
    return (
      <button
        type="button"
        role="menuitem"
        className={`app-header__menu-item${className ? ` ${className}` : ""}`}
        onClick={handleClick}
      >
        <CompassIcon className="app-header__menu-icon" aria-hidden="true" />
        Take tour
      </button>
    );
  }

  if (variant === "header") {
    return (
      <button
        type="button"
        className={`app-header__text-btn${className ? ` ${className}` : ""}`}
        onClick={handleClick}
        aria-label="Take the app tour"
      >
        Take tour
      </button>
    );
  }

  if (variant === "fab") {
    return (
      <button
        type="button"
        className={`tour-fab${className ? ` ${className}` : ""}`}
        onClick={handleClick}
        aria-label="Take the app tour"
        title="Take tour"
      >
        <CompassIcon className="tour-fab__icon" aria-hidden="true" />
        <span className="tour-fab__label">Tour</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`take-tour-btn${className ? ` ${className}` : ""}`}
      onClick={handleClick}
      aria-label="Take the app tour"
    >
      <CompassIcon className="take-tour-btn__icon" aria-hidden="true" />
      <span>Take a tour</span>
    </button>
  );
}
