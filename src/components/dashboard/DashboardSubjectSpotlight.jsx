import { Link } from "react-router-dom";
import Loader from "../core/Loader";
import { PaperIcon, RepeatIcon, TopicIcon } from "../icons/sidebar";
import { ROUTES } from "../../routes/paths";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import { formatPaperLabel } from "../../utils/examVariant";
import {
  useGetMostAskedTopicsQuery,
  useGetPapersForSubjectQuery,
} from "../../store/contentApi";

const SUBJECT_STATS = [
  { key: "papers", label: "Papers", icon: PaperIcon, tone: "blue" },
  { key: "questions", label: "Questions", icon: RepeatIcon, tone: "indigo" },
  { key: "topics", label: "Topics", icon: TopicIcon, tone: "violet" },
];

function formatStatValue(value) {
  if (value == null) return "—";
  return Number(value).toLocaleString();
}

function SubjectStatTile({ value, label, icon: Icon, tone }) {
  return (
    <div className={`dashboard-hub__stat dashboard-hub__stat--${tone}`}>
      <Icon className="dashboard-hub__stat-icon" aria-hidden="true" />
      <div className="dashboard-hub__stat-body">
        <span className="dashboard-hub__stat-value">{formatStatValue(value)}</span>
        <span className="dashboard-hub__stat-label">{label}</span>
      </div>
    </div>
  );
}

function TopicBars({ topics }) {
  if (!topics.length) return null;

  const maxAppearances = Math.max(...topics.map((topic) => topic.totalAppearances), 1);

  return (
    <div className="dashboard-spotlight__topics" aria-label="Top topics by appearances">
      <h4 className="dashboard-spotlight__subheading">Highest-yield topics</h4>
      <ul className="dashboard-spotlight__bars">
        {topics.slice(0, 5).map((topic) => (
          <li key={topic.id} className="dashboard-spotlight__bar-row">
            <div className="dashboard-spotlight__bar-head">
              <span className="dashboard-spotlight__bar-label">{topic.name}</span>
              <span className="dashboard-spotlight__bar-meta">
                {topic.totalAppearances}× · {topic.questionCount} Q
              </span>
            </div>
            <div className="dashboard-spotlight__bar-track" aria-hidden="true">
              <div
                className="dashboard-spotlight__bar-fill"
                style={{ width: `${Math.round((topic.totalAppearances / maxAppearances) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function DashboardSubjectSpotlight({ subject }) {
  const { data: papers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subject?.id, {
    skip: !subject?.id,
  });
  const { data: topics = [], isFetching: topicsLoading } = useGetMostAskedTopicsQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );

  if (!subject) {
    return (
      <div className="dashboard-spotlight dashboard-spotlight--empty">
        <p className="dashboard-spotlight__empty-text">
          Choose a semester and subject above to see its papers, top topics, and shortcuts.
        </p>
      </div>
    );
  }

  const name = subjectDisplayName(subject);
  const recentPapers = papers.slice(0, 4);
  const totalQuestions = topics.reduce((sum, topic) => sum + topic.questionCount, 0);
  const statValues = {
    papers: papers.length,
    questions: totalQuestions,
    topics: topics.length,
  };

  return (
    <div className="dashboard-spotlight" aria-label={`${name} overview`}>
      <div className="dashboard-spotlight__head">
        <p className="dashboard-spotlight__eyebrow">Subject spotlight</p>
        <h3 className="dashboard-spotlight__title">{name}</h3>
      </div>

      <div className="dashboard-hub__stats dashboard-spotlight__stats" aria-label="Subject totals">
        {SUBJECT_STATS.map(({ key, label, icon, tone }) => (
          <SubjectStatTile
            key={key}
            value={statValues[key]}
            label={label}
            icon={icon}
            tone={tone}
          />
        ))}
      </div>

      <div className="dashboard-spotlight__grid">
        <div className="dashboard-spotlight__panel">
          <h4 className="dashboard-spotlight__subheading">Past papers in archive</h4>
          {papersLoading ? (
            <Loader size="sm" label="Loading papers…" />
          ) : recentPapers.length === 0 ? (
            <p className="dashboard-spotlight__muted">No processed papers yet.</p>
          ) : (
            <ul className="dashboard-spotlight__papers">
              {recentPapers.map((paper) => (
                <li key={paper.id}>
                  <Link to={ROUTES.browsePaper} className="dashboard-spotlight__paper-link">
                    <span>{formatPaperLabel(paper)}</span>
                    <span className="dashboard-spotlight__paper-meta">
                      {paper.total_questions ?? "—"} Q
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {papers.length > recentPapers.length && (
            <p className="dashboard-spotlight__muted">+ {papers.length - recentPapers.length} more in archive</p>
          )}
        </div>

        <div className="dashboard-spotlight__panel">
          {topicsLoading ? (
            <Loader size="sm" label="Loading topics…" />
          ) : (
            <TopicBars topics={topics} />
          )}
        </div>
      </div>

      <div className="dashboard-spotlight__actions">
        <Link to={ROUTES.mostAppeared} className="dashboard-spotlight__action">
          Top Questions
        </Link>
        <Link to={ROUTES.mostTopics} className="dashboard-spotlight__action">
          Key Topics
        </Link>
        <Link to={ROUTES.syllabusSearch} className="dashboard-spotlight__action dashboard-spotlight__action--ai">
          AI syllabus search
        </Link>
        <Link to={ROUTES.predicted} className="dashboard-spotlight__action">
          AI Mock Papers
        </Link>
      </div>
    </div>
  );
}
