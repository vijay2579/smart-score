import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { LockIcon } from "../icons";
import "../../styles/core/FilterLockOverlay.scss";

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
