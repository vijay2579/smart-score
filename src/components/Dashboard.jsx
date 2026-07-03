import { Link } from "react-router-dom";
import UnlockedSubjectsSection from "./core/UnlockedSubjectsSection";
import AiPredictionNotice from "./core/AiPredictionNotice";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";
import { PAGE_SHELL } from "../styles/ui";
import "../styles/component/Dashboard.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

function CheckIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function ChevronIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

function RepeatIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

function TopicIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

function KeywordIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20.6 12.5l-8.4 8.4a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.3a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.4z" />
      <circle cx="15.5" cy="7.5" r="1.5" />
    </svg>
  );
}

function PredictIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

function PaperIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6" />
      <path d="M9 17h6" />
    </svg>
  );
}

function BookmarkIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

const ENCOURAGEMENT = [
  "Consistency beats cramming — small sessions add up.",
  "Progress over perfection. You're on the right track.",
];

const FEATURES = [
  {
    to: ROUTES.mostAppeared,
    title: "Top Questions",
    description: "The questions that keep resurfacing, ranked by exactly how often they've repeated.",
    icon: RepeatIcon,
    tone: "blue",
  },
  {
    to: ROUTES.mostTopics,
    title: "Key Topics",
    description: "See which topics carry the most exam weight before you decide where to start.",
    icon: TopicIcon,
    tone: "indigo",
  },
  {
    to: ROUTES.mostKeywords,
    title: "Keyword Trends",
    description: "The terms and concepts examiners circle back to most, visualised at a glance.",
    icon: KeywordIcon,
    tone: "violet",
  },
  {
    to: ROUTES.predicted,
    title: "Model Papers",
    description: "Full mock papers, built from years of exam patterns for your subject — ready when you are.",
    icon: PredictIcon,
    tone: "amber",
  },
  {
    to: ROUTES.browsePaper,
    title: "Paper Archive",
    description: "Every past paper for your subject, organised by year and session and ready to search.",
    icon: PaperIcon,
    tone: "sky",
  },
  {
    to: ROUTES.bookmarks,
    title: "Saved",
    description: "Every question you've flagged, kept in one place for focused, last-minute revision.",
    icon: BookmarkIcon,
    tone: "rose",
  },
];

export default function Dashboard() {
  const { profile } = useAuth();
  const firstName = profile?.first_name;

  return (
    <div className={`dashboard-screen ${PAGE_SHELL} dashboard-screen--compact`}>
      <AiPredictionNotice />

      <section className="dashboard-hero" aria-label="Welcome">
        <span className="dashboard-hero__badge">
          <SparkleIcon className="dashboard-hero__sparkle" />
          Your study hub
        </span>

        <h1 className="dashboard-hero__title">{firstName ? `Welcome back, ${firstName}!` : "Welcome back!"}</h1>

        <p className="dashboard-hero__message">
          Every focused session <span className="dashboard-hero__highlight">compounds</span> — stay consistent and keep
          moving forward. <span className="dashboard-hero__highlight">You&apos;ve got this.</span>
        </p>

        <ul className="dashboard-hero__points">
          {ENCOURAGEMENT.map((point) => (
            <li key={point} className="dashboard-hero__point">
              <CheckIcon className="dashboard-hero__point-icon" />
              <span>{point}</span>
            </li>
          ))}
        </ul>

        <UnlockedSubjectsSection embedded />
      </section>

      <section className="dashboard-features" aria-label="Study tools">
        <h2 className="dashboard-features__heading">Where to go next</h2>

        <div className="dashboard-features__grid">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Link key={feature.to} to={feature.to} className={`dashboard-feature dashboard-feature--${feature.tone}`}>
                <span className="dashboard-feature__icon" aria-hidden="true">
                  <Icon className="dashboard-feature__icon-svg" />
                </span>
                <span className="dashboard-feature__body">
                  <span className="dashboard-feature__title">{feature.title}</span>
                  <span className="dashboard-feature__desc">{feature.description}</span>
                </span>
                <ChevronIcon className="dashboard-feature__chevron" aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
