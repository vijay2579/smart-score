import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES, UNIT_SEARCH_LABEL } from "../routes/paths";
import { PAGE_SHELL } from "../styles/ui";
import "../styles/component/Dashboard.scss";

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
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

function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

const EXTERNAL_SECTION = {
  key: "External",
  detail: "AI analyses past papers — repeat marks ranked for you",
};

const INTERNAL_SECTION = {
  key: "Internal",
  detail: "AI maps units to matched exam questions",
};

const EXTERNAL_TOOLS = [
  {
    to: ROUTES.mostAppeared,
    title: "Top Questions",
    points: [
      "Repeat questions ranked by marks — your fastest path to more scores.",
      "High-mark repeats sorted to the top — best place to start.",
    ],
    icon: RepeatIcon,
    tone: "blue",
  },
  {
    to: ROUTES.mostTopics,
    title: "Key Topics",
    points: [
      "Syllabus areas ranked by marks asked — revise where the weight sits.",
      "Spot heavy units before lighter chapters.",
    ],
    icon: TopicIcon,
    tone: "indigo",
  },
  {
    to: ROUTES.mostKeywords,
    title: "Keyword Trends",
    points: [
      "Terms examiners keep returning to — easy marks at a glance.",
      "Visual trends that show what keeps scoring year after year.",
    ],
    icon: KeywordIcon,
    tone: "violet",
  },
  {
    to: ROUTES.predicted,
    title: "Model Papers",
    points: [
      "Full mocks built from real patterns — practise like exam day.",
      "Same layout, marks, and format as your actual paper.",
    ],
    icon: PredictIcon,
    tone: "amber",
  },
  {
    to: ROUTES.browsePaper,
    title: "Paper Archive",
    points: [
      "Every past paper for your subject — browse, filter, and score from.",
      "Study what was actually asked — zero guesswork.",
    ],
    icon: PaperIcon,
    tone: "sky",
  },
  {
    to: ROUTES.bookmarks,
    title: "Saved",
    points: [
      "Every question you flagged — your personal mark-boost list.",
      "Revisit weak spots before the exam in one focused list.",
    ],
    icon: BookmarkIcon,
    tone: "rose",
  },
];

const INTERNAL_TOOL = {
  to: ROUTES.syllabusSearch,
  title: UNIT_SEARCH_LABEL,
  points: [
    "Paste your unit — get every matching exam question",
    "Internals due? Revise only what you're covering now",
    "No PDF hunting — the bank finds questions for you",
    "Fresh after every lecture — lock in easy unit marks",
    "Turn module names into a ready-made practice set",
    "Spot syllabus gaps before the unit test hits",
    "Study your desk notes, not the entire textbook",
    "One search — targeted marks, zero wasted hours",
    "Syllabus in, scored answers out — that simple",
  ],
};

export default function Dashboard() {
  const { profile } = useAuth();
  const firstName = profile?.first_name?.trim();

  return (
    <div className={`dashboard ${PAGE_SHELL}`}>
      <header className="dashboard-hero" aria-label="Welcome" data-tour="dashboard-hero">
        <span className="dashboard-hero__accent" aria-hidden="true" />

        <div className="dashboard-hero__topbar">
          <span className="dashboard-hero__badge dashboard-hero__badge--brand">
            <SparkleIcon className="dashboard-hero__badge-icon" />
            Smart Score · exam intelligence
          </span>
        </div>

        <div className="dashboard-hero__body">
          <aside className="dashboard-hero__story" aria-label="Built by a student">
            <p className="dashboard-hero__story-title">
              I sat on the last bench. I still wanted the marks.
            </p>
            <p className="dashboard-hero__story-text">
              No all-nighters. No reading the whole textbook. Smart Score finds the questions that
              keep coming back and the topics that carry weight — so you score big without burning
              out.
            </p>
            <p className="dashboard-hero__story-kicker">
              Lazy study. Loud results. You&apos;re going to love this.
            </p>
            <p className="dashboard-hero__story-love">
              Created by a backbencher, with much love{" "}
              <span className="dashboard-hero__story-heart" aria-hidden="true">
                ♥
              </span>
            </p>
          </aside>

          <div className="dashboard-hero__content">
            <div className="dashboard-hero__pitch">
              {firstName && <p className="dashboard-hero__name">{firstName},</p>}

              <h1 className="dashboard-hero__headline">
                The marks you need aren&apos;t in the textbook — they&apos;re in the{" "}
                <span className="dashboard-hero__highlight">patterns.</span>
              </h1>

              <p className="dashboard-hero__lead">
                Our AI reads your subject&apos;s full exam history and ranks repeating questions,
                heavy-mark units, and what to revise first — so you walk in already knowing what
                scores.
              </p>

              <p className="dashboard-hero__lead-accent">
                Study smart. Score bigger. That&apos;s the whole point.
              </p>
            </div>
          </div>
        </div>

        <div className="dashboard-hero__footer">
          <p className="dashboard-hero__tagline">
            Pick your subject above, open a tool below —{" "}
            <strong>your marks are already mapped out.</strong>
          </p>
        </div>
      </header>

      <div className="dashboard-toolkit" aria-label="Study tools">
        <section className="dashboard-toolkit__external" aria-label="External preparations" data-tour="dashboard-external">
          <p className="dashboard-toolkit__label dashboard-toolkit__label--external">
            <span className="dashboard-toolkit__label-key">{EXTERNAL_SECTION.key}</span>
            <span className="dashboard-toolkit__label-sep" aria-hidden="true">·</span>
            <span className="dashboard-toolkit__label-detail">{EXTERNAL_SECTION.detail}</span>
          </p>
          <div className="dashboard-toolkit__grid">
            {EXTERNAL_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <Link key={tool.to} to={tool.to} className={`dashboard-tile dashboard-tile--${tool.tone}`}>
                  <div className="dashboard-tile__head">
                    <span className="dashboard-tile__icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span className="dashboard-tile__title">{tool.title}</span>
                  </div>
                  <ul className="dashboard-tile__points">
                    {tool.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="dashboard-toolkit__internal" aria-label="Internal preparations" data-tour="dashboard-internal">
          <p className="dashboard-toolkit__label dashboard-toolkit__label--internal">
            <span className="dashboard-toolkit__label-key">{INTERNAL_SECTION.key}</span>
            <span className="dashboard-toolkit__label-sep" aria-hidden="true">·</span>
            <span className="dashboard-toolkit__label-detail">{INTERNAL_SECTION.detail}</span>
          </p>
          <Link to={INTERNAL_TOOL.to} className="dashboard-tile dashboard-tile--internal">
            <div className="dashboard-tile__head">
              <span className="dashboard-tile__icon" aria-hidden="true">
                <SearchIcon />
              </span>
              <span className="dashboard-tile__title">{INTERNAL_TOOL.title}</span>
            </div>
            <ul className="dashboard-tile__points">
              {INTERNAL_TOOL.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </Link>
        </section>
      </div>
    </div>
  );
}
