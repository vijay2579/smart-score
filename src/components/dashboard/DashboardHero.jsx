import { Link } from "react-router-dom";
import { PaperIcon, RepeatIcon, SearchIcon, TopicIcon } from "../icons/sidebar";
import { SparkleIcon } from "../icons";
import { ROUTES, UNIT_SEARCH_LABEL } from "../../routes/paths";
import "../../styles/component/DashboardHero.scss";

// Each point doubles as a shortcut into the tool it describes, so the
// "how this helps you score marks" explainer and the first action a
// student takes are the same click — no separate teaser section needed.
const SCORE_POINTS = [
  {
    to: ROUTES.mostAppeared,
    icon: RepeatIcon,
    text: "See exactly which questions repeat most across years — Top Questions ranks them so you revise those first.",
  },
  {
    to: ROUTES.mostTopics,
    icon: TopicIcon,
    text: "Key Topics & Keyword Trends show where marks cluster, so revision time goes to what actually counts.",
  },
  {
    to: ROUTES.syllabusSearch,
    icon: SearchIcon,
    text: `Paste your syllabus into ${UNIT_SEARCH_LABEL} for matched questions plus a full AI study plan and priorities.`,
  },
  {
    to: ROUTES.browsePaper,
    icon: PaperIcon,
    text: "Practice under real exam conditions with full past papers and AI-generated model papers before exam day.",
  },
];

export default function DashboardHero() {
  return (
    <section className="dashboard-hero" aria-label="How Smart Score helps you score more marks" data-tour="dashboard-toolkit">
      <span className="dashboard-hero__badge">
        <SparkleIcon className="dashboard-hero__sparkle" />
        Built from real past papers
      </span>

      <h2 className="dashboard-hero__title">Score more marks — know what to study before you open a textbook.</h2>

      <p className="dashboard-hero__lead">
        Smart Score analyses{" "}
        <span className="dashboard-hero__highlight">years of real past exam papers</span> for your university,
        branch, and semester, then ranks every question and topic by{" "}
        <span className="dashboard-hero__highlight">how often it repeats and how many marks it carries</span>.
        Instead of revising everything equally, you spend your limited time on what's most likely to actually
        appear.
      </p>

      <div className="dashboard-hero__grid">
        {SCORE_POINTS.map(({ to, icon: Icon, text }) => (
          <Link key={to} to={to} className="dashboard-hero__point">
            <Icon className="dashboard-hero__point-icon" />
            <span>{text}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
