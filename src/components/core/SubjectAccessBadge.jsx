import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { subjectAccessBadge } from "../../utils/date";
import { BADGE, BADGE_VARIANTS } from "../../styles/ui";

// Small access indicator for a paid subject in the global filter bar —
// renders nothing for free subjects or while access hasn't been
// confirmed yet, so it never flashes a misleading state.
export default function SubjectAccessBadge({ subjectId, className = "" }) {
  const { hasAccess, isPaidSubject, expiresAt, isLoading } = useSubjectAccess(subjectId);

  if (!subjectId || isLoading || !isPaidSubject || !hasAccess) return null;

  const { text, variant } = subjectAccessBadge({ expiresAt });

  return <span className={`${BADGE} ${BADGE_VARIANTS[variant]} ${className}`}>{text}</span>;
}
