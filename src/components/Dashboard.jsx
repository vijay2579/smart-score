import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";
import { CARD, PAGE_CONTAINER, PAGE_SUBTITLE, PAGE_TITLE } from "../styles/ui";
import "../styles/component/Dashboard.scss";

const FEATURES = [
  {
    to: ROUTES.mostAppeared,
    title: "Most Appeared Questions",
    description: "See which questions keep coming back across every paper, ranked by how often they repeat.",
  },
  {
    to: ROUTES.mostTopics,
    title: "Most Asked Topics",
    description: "Know exactly which topics deserve the most study time before your next exam.",
  },
  {
    to: ROUTES.mostKeywords,
    title: "Most Asked Keywords",
    description: "Spot the concepts and terms examiners keep circling back to.",
  },
  {
    to: ROUTES.predicted,
    title: "Predicted Questions",
    description: "AI-ranked, high-probability questions to prioritise for your next exam.",
  },
  {
    to: ROUTES.bookmarks,
    title: "Bookmarks",
    description: "Jump back into the questions you've saved for focused revision.",
  },
];

export default function Dashboard() {
  const { profile } = useAuth();
  const firstName = profile?.first_name;

  return (
    <div className={`dashboard-screen ${PAGE_CONTAINER}`}>
      <h1 className={PAGE_TITLE}>{firstName ? `Welcome back, ${firstName}!` : "Welcome back!"}</h1>
      <p className={PAGE_SUBTITLE}>
        Here&apos;s where your exam prep starts — pick a tool below to dig into your subjects.
      </p>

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
