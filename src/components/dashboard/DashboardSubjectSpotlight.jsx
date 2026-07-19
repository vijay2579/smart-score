import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Loader from "../core/Loader";
import UnlockSubjectButton from "../core/UnlockSubjectButton";
import { PaperIcon, RepeatIcon, TopicIcon } from "../icons/sidebar";
import { usePaperArchive } from "../../context/PaperArchiveContext";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { ROUTES } from "../../routes/paths";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import { formatPaperLabel } from "../../utils/examVariant";
import {
  useGetMostAskedTopicsQuery,
  useGetPapersForSubjectQuery,
} from "../../store/contentApi";

const SUBJECT_STATS = [
  { key: "papers", label: "Papers", icon: PaperIcon, tone: "blue", to: ROUTES.browsePaper },
  { key: "questions", label: "Questions", icon: RepeatIcon, tone: "indigo", to: ROUTES.mostAppeared },
  { key: "topics", label: "Topics", icon: TopicIcon, tone: "violet", to: ROUTES.mostTopics },
];

function formatStatValue(value) {
  if (value == null) return "—";
  return Number(value).toLocaleString();
}

function SubjectStatLink({ to, value, label, icon: Icon, tone, subject, onNavigate }) {
  function handleClick() {
    onNavigate(subject);
  }

  return (
    <Link
      to={to}
      onClick={handleClick}
      className={`dashboard-hub__stat dashboard-hub__stat--${tone} dashboard-hub__stat--link`}
      aria-label={`View ${label.toLowerCase()} for ${subjectDisplayName(subject)}`}
    >
      <Icon className="dashboard-hub__stat-icon" aria-hidden="true" />
      <div className="dashboard-hub__stat-body">
        <span className="dashboard-hub__stat-value">{formatStatValue(value)}</span>
        <span className="dashboard-hub__stat-label">{label}</span>
      </div>
    </Link>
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

const PREVIEW_PAPER_COUNT = 4;

export default function DashboardSubjectSpotlight({ subject }) {
  const { setSubject, setSemester } = useSelectedSubject();
  const { setPaper } = usePaperArchive();
  const { freePapersCount, freeTopicsCount } = usePaywallSettings();
  const { hasAccess, isPaidSubject } = useSubjectAccess(subject?.id);
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });
  const [showAllPapers, setShowAllPapers] = useState(false);
  const { data: papers = [], isFetching: papersLoading } = useGetPapersForSubjectQuery(subject?.id, {
    skip: !subject?.id,
  });
  const { data: topics = [], isFetching: topicsLoading } = useGetMostAskedTopicsQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );

  useEffect(() => {
    setShowAllPapers(false);
  }, [subject?.id]);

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
  const previewPaperCount = isLocked ? freePapersCount : PREVIEW_PAPER_COUNT;
  const hiddenPaperCount = Math.max(papers.length - previewPaperCount, 0);
  const visiblePapers = showAllPapers ? papers : papers.slice(0, previewPaperCount);
  const totalQuestions = topics.reduce((sum, topic) => sum + topic.questionCount, 0);
  const statValues = {
    papers: papers.length,
    questions: totalQuestions,
    topics: topics.length,
  };

  function selectSubjectForNavigation(nextSubject) {
    setSubject(nextSubject);
    if (typeof nextSubject?.semester === "number") {
      setSemester(nextSubject.semester);
    }
  }

  function openPaperInArchive(paper) {
    selectSubjectForNavigation(subject);
    setPaper(paper);
  }

  return (
    <div className="dashboard-spotlight" aria-label={`${name} overview`}>
      <div className="dashboard-spotlight__head">
        <p className="dashboard-spotlight__eyebrow">Subject spotlight</p>
        <div className="dashboard-spotlight__title-row">
          <h3 className="dashboard-spotlight__title">{name}</h3>
          {isLocked && (
            <UnlockSubjectButton className="dashboard-spotlight__unlock-btn">Unlock</UnlockSubjectButton>
          )}
        </div>
      </div>

      <div className="dashboard-hub__stats dashboard-spotlight__stats" aria-label="Subject totals">
        {SUBJECT_STATS.map(({ key, label, icon, tone, to }) => (
          <SubjectStatLink
            key={key}
            to={to}
            value={statValues[key]}
            label={label}
            icon={icon}
            tone={tone}
            subject={subject}
            onNavigate={selectSubjectForNavigation}
          />
        ))}
      </div>

      <div className="dashboard-spotlight__grid">
        <div className="dashboard-spotlight__panel">
          <h4 className="dashboard-spotlight__subheading">Past papers in archive</h4>
          {papersLoading ? (
            <Loader size="sm" label="Loading papers…" />
          ) : visiblePapers.length === 0 ? (
            <p className="dashboard-spotlight__muted">No processed papers yet.</p>
          ) : (
            <ul
              className={`dashboard-spotlight__papers${
                showAllPapers ? " dashboard-spotlight__papers--scroll" : ""
              }`}
            >
              {visiblePapers.map((paper) => (
                <li key={paper.id}>
                  <Link
                    to={ROUTES.browsePaper}
                    state={{ archivePaper: paper }}
                    onClick={() => openPaperInArchive(paper)}
                    className="dashboard-spotlight__paper-link"
                  >
                    <span>{formatPaperLabel(paper)}</span>
                    <span className="dashboard-spotlight__paper-meta">
                      {paper.total_questions ?? "—"} Q
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {!showAllPapers && hiddenPaperCount > 0 && !isLocked && (
            <button
              type="button"
              onClick={() => setShowAllPapers(true)}
              className="dashboard-spotlight__more-link"
            >
              + {hiddenPaperCount} more in archive
            </button>
          )}
          {!showAllPapers && hiddenPaperCount > 0 && isLocked && (
            <p className="dashboard-spotlight__muted dashboard-spotlight__lock-note">
              {hiddenPaperCount} more session{hiddenPaperCount === 1 ? "" : "s"} in the archive —{" "}
              <UnlockSubjectButton>Unlock</UnlockSubjectButton>
            </p>
          )}
        </div>

        <div className="dashboard-spotlight__panel">
          {topicsLoading ? (
            <Loader size="sm" label="Loading topics…" />
          ) : (
            <TopicBars topics={isLocked ? topics.slice(0, freeTopicsCount) : topics} />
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
