import { Link, Outlet } from "react-router-dom";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import LegalLinkButton from "../components/legal/LegalLinkButton";
import { ROUTES } from "../routes/paths";
import "../styles/component/AuthLayout.scss";
import "../styles/core/SmartScoreLogo.scss";
import "../styles/core/StudentMobileType.scss";

function TargetIcon(props) {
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
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ClockIcon(props) {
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
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

function TrendingUpIcon(props) {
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
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </svg>
  );
}

const HIGHLIGHTS = [
  {
    icon: TargetIcon,
    title: "Spot the patterns",
    description:
      "Years of past papers, decoded — see exactly which questions your professors love to repeat.",
  },
  {
    icon: ClockIcon,
    title: "Study smarter, not longer",
    description:
      "Skip the guesswork. Revise the topics most likely to show up, first.",
  },
  {
    icon: TrendingUpIcon,
    title: "Walk in confident",
    description:
      "Know your syllabus's hotspots before anyone else in class does.",
  },
];

export default function AuthLayout() {
  return (
    <div className="auth-backdrop app-student-surface relative">
      <div className="hidden w-full max-w-md lg:block">
        <Link
          to={ROUTES.signIn}
          className="auth-brand text-inherit no-underline"
        >
          <SmartScoreLogo markSize={36} />
        </Link>

        <h1 className="auth-headline">
          Ace exams with the questions that actually matter.
        </h1>
        <p className="auth-lead">
          Smart Score turns years of past question papers into your personal
          exam cheat sheet — minus the cheating.
        </p>

        <ul className="auth-highlights">
          {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
            <li key={title} className="auth-highlights__item">
              <span className="auth-highlights__icon" aria-hidden="true">
                <Icon className="h-5 w-5" />
              </span>
              <div>
                <p className="auth-highlights__title">{title}</p>
                <p className="auth-highlights__desc">{description}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="w-full max-w-md">
        <div className="mb-5 text-center lg:hidden">
          <Link
            to={ROUTES.signIn}
            className="auth-brand auth-brand--center text-inherit no-underline"
          >
            <SmartScoreLogo markSize={32} />
          </Link>
          <p className="auth-mobile-tagline">
            Ace exams with the questions that actually matter.
          </p>
        </div>

        <div className="auth-card">
          <Outlet />
        </div>

        <p className="auth-legal-links">
          By continuing you agree to our{" "}
          <LegalLinkButton doc="terms">Terms</LegalLinkButton>,{" "}
          <LegalLinkButton doc="privacy">Privacy Policy</LegalLinkButton>, and{" "}
          <LegalLinkButton doc="refund">Refund Policy</LegalLinkButton>.
        </p>
      </div>
    </div>
  );
}
