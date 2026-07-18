import { lazy, Suspense } from "react";
import { SparkleIcon } from "../icons";
import { PaperIcon, RepeatIcon, TopicIcon } from "../icons/sidebar";
import Loader from "../core/Loader";
import SubjectPicker from "../core/SubjectPicker";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import useAutoSelectOverviewSubject from "../../hooks/useAutoSelectOverviewSubject";
import { useGetDashboardOverviewQuery } from "../../store/contentApi";
import DashboardSubjectSpotlight from "./DashboardSubjectSpotlight";

const DashboardBranchCharts = lazy(() => import("./DashboardBranchCharts"));

const BRANCH_STATS = [
  { key: "papers", label: "Past papers", icon: PaperIcon, tone: "blue" },
  { key: "questions", label: "Unique questions", icon: RepeatIcon, tone: "indigo" },
  { key: "subjects", label: "Subjects tracked", icon: TopicIcon, tone: "violet" },
  { key: "semesters", label: "Semesters covered", icon: SparkleIcon, tone: "amber" },
];

function formatStatValue(value) {
  if (value == null) return "—";
  return Number(value).toLocaleString();
}

function BranchStatTile({ value, label, icon: Icon, tone }) {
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

export default function DashboardOverview() {
  const { profile } = useAuth();
  const { subject } = useSelectedSubject();
  useAutoSelectOverviewSubject();

  const { data: overview, isLoading: overviewLoading } = useGetDashboardOverviewQuery(
    { branchId: profile?.branch_id, programId: profile?.program_id },
    { skip: !profile?.branch_id },
  );

  const totals = overview?.totals;

  return (
    <div className="dashboard-overview" data-tour="dashboard-toolkit">
      <section className="dashboard-hub" aria-label="Branch overview and subject spotlight">
        <header className="dashboard-hub__intro">
          <span className="dashboard-hub__badge">
            <SparkleIcon className="dashboard-hub__badge-icon" />
            Your exam intelligence hub
          </span>
          <h1 className="dashboard-hub__title">Everything for your branch — in one place.</h1>
        </header>

        {overviewLoading ? (
          <div className="dashboard-hub__loading">
            <Loader label="Loading your overview…" />
          </div>
        ) : (
          totals && (
            <div className="dashboard-hub__stats" aria-label="Branch totals">
              {BRANCH_STATS.map(({ key, label, icon, tone }) => (
                <BranchStatTile
                  key={key}
                  value={totals[key]}
                  label={label}
                  icon={icon}
                  tone={tone}
                />
              ))}
            </div>
          )
        )}

        <div className="dashboard-hub__picker">
          <p className="dashboard-hub__picker-label">Semester & subject</p>
          <SubjectPicker compact />
        </div>

        <div className="dashboard-hub__spotlight">
          <DashboardSubjectSpotlight subject={subject} />
        </div>

        {!overviewLoading && overview?.semesterStats?.length > 0 && (
          <Suspense
            fallback={
              <div className="dashboard-hub__charts-loading">
                <Loader size="sm" label="Loading charts…" />
              </div>
            }
          >
            <DashboardBranchCharts
              semesterStats={overview.semesterStats}
              currentSemester={profile?.current_sem}
            />
          </Suspense>
        )}
      </section>
    </div>
  );
}
