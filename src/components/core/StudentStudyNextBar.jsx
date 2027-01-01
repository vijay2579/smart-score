import { Link, useLocation } from "react-router-dom";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { ROUTES } from "../../routes/paths";
import { buildSubjectDeepLink } from "../../utils/publicVtuBrowse";
import { subjectDisplayName } from "../../utils/subjectDisplay";
import "../../styles/core/StudentStudyNextBar.scss";

const SUBJECT_LINKS = [
  { to: ROUTES.mostAppeared, title: "Top Questions", desc: "Most repeated past-paper questions" },
  { to: ROUTES.mostTopics, title: "AI Key Topics", desc: "Highest-weightage exam topics" },
  { to: ROUTES.mostKeywords, title: "AI Keyword Trends", desc: "Recurring exam concepts & keywords" },
  { to: ROUTES.predicted, title: "Predicted Exam Paper", desc: "Module-wise model question papers" },
  { to: ROUTES.syllabusSearch, title: "Syllabus Predictor", desc: "Match your syllabus for expected questions" },
  { to: ROUTES.browsePaper, title: "Previous Papers", desc: "Browse full past VTU exam sessions" },
];

const GENERAL_LINKS = [
  { to: ROUTES.mostAppeared, title: "Top Questions", desc: "Most repeated VTU exam questions" },
  { to: ROUTES.browsePaper, title: "Previous Papers", desc: "Browse past VTU exam sessions" },
  { to: ROUTES.syllabusSearch, title: "Predicted Questions", desc: "AI syllabus-to-paper prediction report" },
  { to: ROUTES.cgpaCalculator, title: "VTU CGPA Calculator", desc: "Calculate credit-weighted CGPA" },
  { to: ROUTES.dashboard, title: "Browse All Subjects", desc: "Explore 2022 & 2025 VTU branches" },
];

/**
 * Natural cross-navigation strip at the bottom of student study pages.
 * Helps students explore related study tools for the same subject (which also
 * increases organic pages per session and AdSense page views).
 */
export default function StudentStudyNextBar({ mode = "auto", className = "" }) {
  const { pathname } = useLocation();
  const { branchId, semester, subject } = useSelectedSubject();
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";

  const useSubjectMode = mode === "subject" || (mode === "auto" && Boolean(subject));
  const pool = useSubjectMode ? SUBJECT_LINKS : GENERAL_LINKS;
  const links = pool.filter((item) => item.to !== normalizedPath).slice(0, 4);

  if (!links.length) return null;

  const heading = useSubjectMode && subject
    ? `Continue studying ${subjectDisplayName(subject)}`
    : "Explore more VTU study tools";

  return (
    <nav
      className={`student-study-next${className ? ` ${className}` : ""}`}
      aria-label="Continue studying"
    >
      <div className="student-study-next__head">
        <span className="student-study-next__eyebrow">Keep going</span>
        <h2 className="student-study-next__title">{heading}</h2>
      </div>
      <div className="student-study-next__grid">
        {links.map((item) => {
          const href = useSubjectMode && subject?.id
            ? buildSubjectDeepLink(item.to, { branchId, semester, subjectId: subject.id })
            : item.to;
          return (
            <Link key={item.to} to={href} className="student-study-next__card">
              <span className="student-study-next__card-title">{item.title}</span>
              <span className="student-study-next__card-desc">{item.desc}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
