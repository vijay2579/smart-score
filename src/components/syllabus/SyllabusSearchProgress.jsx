import { Link } from "react-router-dom";
import { INSIGHTS_LABEL, ROUTES } from "../../routes/paths";

export default function SyllabusSearchProgress({ secondsLeft = 30, totalSeconds = 30 }) {
  const safeSeconds = Math.max(0, Math.min(totalSeconds, Number(secondsLeft) || 0));
  const elapsedPct = Math.min(
    100,
    Math.max(0, Math.round(((totalSeconds - safeSeconds) / Math.max(totalSeconds, 1)) * 100)),
  );

  return (
    <div
      className="syllabus-search__progress"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="syllabus-search-timer"
    >
      <span className="syllabus-search__spinner" aria-hidden="true" />
      <p className="syllabus-search__progress-status">
        Predicting exam questions from your syllabus…
      </p>
      <p
        className="mt-2 text-lg font-extrabold tabular-nums text-indigo-700"
        data-testid="syllabus-search-countdown"
      >
        {safeSeconds > 0 ? `${safeSeconds}s` : "Almost ready…"}
      </p>
      <div
        className="mx-auto mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-indigo-100"
        aria-hidden="true"
      >
        <div
          className="h-full rounded-full bg-indigo-600 transition-all duration-500"
          style={{ width: `${Math.max(elapsedPct, 4)}%` }}
        />
      </div>
      <p className="syllabus-search__progress-hint">
        Matching your pasted modules against past VTU papers (8 questions per module, max 40). Your saved list will also appear in{" "}
        <Link to={ROUTES.insights} className="syllabus-search__progress-link">
          {INSIGHTS_LABEL}
        </Link>
        .
      </p>
    </div>
  );
}
