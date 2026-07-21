import { Link, Outlet } from "react-router-dom";
import { SparkleIcon } from "../components/icons";
import SmartScoreLogo from "../components/core/SmartScoreLogo";
import LegalLinkButton from "../components/legal/LegalLinkButton";
import useAuthAiSpotlightCycle from "../hooks/useAuthAiSpotlightCycle";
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

function ScanIcon(props) {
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
      <path d="M4 7V5a1 1 0 0 1 1-1h2M20 7V5a1 1 0 0 0-1-1h-2M4 17v2a1 1 0 0 0 1 1h2M20 17v2a1 1 0 0 1-1 1h-2" />
      <path d="M7 12h10" />
    </svg>
  );
}

function LayersIcon(props) {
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
      <path d="M12 2 2 7l10 5 10-5-10-5z" />
      <path d="M2 17l10 5 10-5" />
      <path d="M2 12l10 5 10-5" />
    </svg>
  );
}

function BoltIcon(props) {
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
      <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

function PaperIcon(props) {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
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

const AI_ENGINES = [
  {
    icon: ScanIcon,
    label: "Paper scan",
    detail: "Reads and structures years of past papers.",
    tone: "blue",
  },
  {
    icon: LayersIcon,
    label: "Pattern rank",
    detail: "Scores repeat questions and topics.",
    tone: "indigo",
  },
  {
    icon: BoltIcon,
    label: "Predict",
    detail: "Forecasts what is likely to return.",
    tone: "violet",
  },
  {
    icon: PaperIcon,
    label: "Predicted paper",
    detail: "Assembles a likely exam paper from repeat hits.",
    tone: "sky",
  },
];

function AiSpotlight({ compact = false, visible = true }) {
  if (!visible) return null;

  return (
    <section
      className={`auth-ai-spotlight auth-ai-spotlight--visible${compact ? " auth-ai-spotlight--compact" : ""}`}
      aria-label="AI-powered platform"
    >
      <span className="auth-ai-spotlight__badge">
        <SparkleIcon className="auth-ai-spotlight__sparkle" />4 AI's · one
        platform
      </span>
      <h2 className="auth-ai-spotlight__title">
        Built with four AI engines working together
      </h2>
      <p className="auth-ai-spotlight__message">
        Smart Score combines four specialised AI systems — each handles a
        different layer of exam prep, so your rankings, predictions, and predicted exam papers are sharper than any
        single model alone.
      </p>
      <ul className="auth-ai-spotlight__grid">
        {AI_ENGINES.map(({ icon: Icon, label, detail, tone }) => (
          <li
            key={label}
            className={`auth-ai-spotlight__chip auth-ai-spotlight__chip--${tone}`}
          >
            <span className="auth-ai-spotlight__chip-icon" aria-hidden="true">
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className="auth-ai-spotlight__chip-body">
              <span className="auth-ai-spotlight__chip-label">{label}</span>
              <span className="auth-ai-spotlight__chip-detail">{detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function AuthLayout() {
  const { visible: showAiSpotlight } = useAuthAiSpotlightCycle();

  return (
    <div className="auth-backdrop app-student-surface relative flex min-h-screen flex-col items-center justify-center gap-8 px-4 py-8 lg:flex-row lg:items-center lg:justify-center lg:gap-16 lg:px-16">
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

        <AiSpotlight compact visible={showAiSpotlight} />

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
