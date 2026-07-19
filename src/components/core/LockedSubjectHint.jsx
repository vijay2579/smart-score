import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { isSubjectPreviewLocked } from "../../utils/subjectAccessDisplay";
import UnlockSubjectButton from "./UnlockSubjectButton";
import "../../styles/core/LockedSubjectHint.scss";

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

export default function LockedSubjectHint({
  className = "",
  message = "",
  unlockLabel = "Unlock",
  unlockClassName = "",
  iconOnly = false,
  withLabel = false,
  ariaLabel = "Unlock subject",
  dataTour,
}) {
  const { profile } = useAuth();
  const { subject } = useSelectedSubject();
  const { openUpgradeModal } = useUpgradeModal();
  const { hasAccess, isPaidSubject, isLoading } = useSubjectAccess(subject?.id);
  const isLocked = isSubjectPreviewLocked({ isPaidSubject, hasAccess });

  if (!subject || isLoading || profile?.is_admin || !isLocked) return null;

  if (iconOnly) {
    return (
      <button
        type="button"
        className={`locked-subject-hint locked-subject-hint--icon-only ${className}`.trim()}
        onClick={() => openUpgradeModal(subject)}
        aria-label={ariaLabel}
        data-tour={dataTour}
      >
        <LockIcon className="locked-subject-hint__icon" />
      </button>
    );
  }

  if (withLabel) {
    return (
      <button
        type="button"
        className={`locked-subject-hint locked-subject-hint--labeled ${className}`.trim()}
        onClick={() => openUpgradeModal(subject)}
        aria-label={ariaLabel}
        data-tour={dataTour}
      >
        <LockIcon className="locked-subject-hint__icon" />
        <span className="locked-subject-hint__label">{unlockLabel}</span>
      </button>
    );
  }

  return (
    <div className={`locked-subject-hint ${className}`.trim()}>
      {message ? <span className="locked-subject-hint__message">{message}</span> : null}
      <UnlockSubjectButton className={unlockClassName}>{unlockLabel}</UnlockSubjectButton>
    </div>
  );
}
