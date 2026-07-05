import { Link } from "react-router-dom";
import { INSIGHTS_LABEL, ROUTES } from "../../routes/paths";

export default function SyllabusSearchProgress() {
  return (
    <div
      className="syllabus-search__progress"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="syllabus-search__spinner" aria-hidden="true" />
      <p className="syllabus-search__progress-status">
        Generating your report using a combination of AI models working together…
      </p>
      <p className="syllabus-search__progress-hint">
        Usually takes less than a minute. When it&apos;s ready, it will appear below and in{" "}
        <Link to={ROUTES.insights} className="syllabus-search__progress-link">
          {INSIGHTS_LABEL}
        </Link>
        .
      </p>
    </div>
  );
}
