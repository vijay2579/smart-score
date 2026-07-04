import { BADGE, BADGE_VARIANTS } from "../../styles/ui";
import "../../styles/core/QuestionCard.scss";
import "../../styles/core/AccordionRow.scss";

function ChevronIcon({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

// Shared ranked-list row (rank badge, title, appearance count badge, a
// proportional progress bar, and a subtitle) that expands on click to
// reveal arbitrary content — used by both Most Asked Topics and Most
// Asked Keywords so each row's questions load lazily, only once
// expanded.
export default function AccordionRow({ rank, title, badgeText, progressRatio, subtitle, isOpen, onToggle, children }) {
  return (
    <div className="border-b border-slate-100 last:border-0">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full cursor-pointer items-center gap-3 py-4 text-left"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-medium text-slate-900">{title}</p>
            <span className={`${BADGE} ${BADGE_VARIANTS.blue} shrink-0`}>{badgeText}</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-500"
              style={{ width: `${Math.max(4, progressRatio * 100)}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
        </div>
        <ChevronIcon open={isOpen} />
      </button>

      {isOpen && (
        // No left indent at any breakpoint — aligning this under the
        // title (past the rank badge) cost ~44px of width on every
        // screen size for no real benefit, since the question cards
        // inside want as much width as they can get.
        <div className="pb-3">
          <div className="accordion-row__scroll question-list max-h-[21rem] overflow-y-auto pr-1">{children}</div>
        </div>
      )}
    </div>
  );
}
