import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { BADGE, BADGE_VARIANTS } from "../../styles/ui";

function formatDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

// Small "you're unlocked until X" indicator for a paid subject —
// renders nothing for free subjects or while access hasn't been
// confirmed yet, so it never flashes a misleading state.
export default function SubjectAccessBadge({ subjectId, className = "" }) {
  const { hasAccess, isPaidSubject, expiresAt, isLoading } = useSubjectAccess(subjectId);

  if (!subjectId || isLoading || !isPaidSubject || !hasAccess) return null;

  return (
    <span className={`${BADGE} ${BADGE_VARIANTS.green} ${className}`}>Unlocked · valid till {formatDate(expiresAt)}</span>
  );
}
