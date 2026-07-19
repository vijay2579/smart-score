import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import "../../styles/core/FilterLockOverlay.scss";

function LockIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export default function FilterLockOverlay({ label = "Unlock subject to use filters" }) {
  const { subject } = useSelectedSubject();
  const { openUpgradeModal } = useUpgradeModal();

  if (!subject) return null;

  return (
    <button
      type="button"
      className="filter-lock-overlay"
      onClick={() => openUpgradeModal(subject)}
      aria-label={label}
    >
      <span className="filter-lock-overlay__badge">
        <LockIcon className="filter-lock-overlay__icon" />
      </span>
    </button>
  );
}
