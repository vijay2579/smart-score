import { Link } from "react-router-dom";
import UnlockedSubjectsSection from "./core/UnlockedSubjectsSection";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";
import { CARD, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";
import "../styles/component/Dashboard.scss";

const FEATURES = [
  {
    to: ROUTES.mostAppeared,
    title: "Top Questions",
    description: "The questions that keep resurfacing, ranked by exactly how often they've repeated.",
  },
  {
    to: ROUTES.mostTopics,
    title: "Key Topics",
    description: "See which topics carry the most exam weight before you decide where to start.",
  },
  {
    to: ROUTES.mostKeywords,
    title: "Keyword Trends",
    description: "The terms and concepts examiners circle back to most, visualised at a glance.",
  },
  {
    to: ROUTES.predicted,
    title: "Model Papers",
    description: "Full mock papers, built from years of exam patterns for your subject — ready when you are.",
  },
  {
    to: ROUTES.browsePaper,
    title: "Paper Archive",
    description: "Every past paper for your subject, organised by year and session and ready to search.",
  },
  {
    to: ROUTES.bookmarks,
    title: "Saved",
    description: "Every question you've flagged, kept in one place for focused, last-minute revision.",
  },
];

export default function Dashboard() {
  const { profile } = useAuth();
  const firstName = profile?.first_name;

  return (
    <div className={`dashboard-screen ${PAGE_CONTAINER}`}>
      <h1 className={PAGE_TITLE}>{firstName ? `Welcome back, ${firstName}!` : "Welcome back!"}</h1>
      <p className={PAGE_SUBTITLE}>
        Your exam prep starts here — every tool below is built from real past papers for your subjects.
      </p>

      <UnlockedSubjectsSection />

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {FEATURES.map((feature) => (
          <Link
            key={feature.to}
            to={feature.to}
            className={`${CARD} block transition hover:border-blue-300 hover:shadow-md`}
          >
            <h2 className="text-base font-semibold text-slate-900">{feature.title}</h2>
            <p className="mt-1.5 text-sm text-slate-500">{feature.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
