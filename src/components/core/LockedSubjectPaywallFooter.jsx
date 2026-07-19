import SubjectPaywall from "./SubjectPaywall";
import { shouldShowLockedSubjectPaywall } from "../../utils/subjectAccessDisplay";

export default function LockedSubjectPaywallFooter({
  subject,
  pricing,
  isLocked,
  visible = true,
  className = "mt-4",
  variant = "preview",
  compact = false,
  ...paywallProps
}) {
  if (!shouldShowLockedSubjectPaywall(isLocked, visible)) return null;

  return (
    <SubjectPaywall
      subject={subject}
      pricing={pricing}
      variant={variant}
      compact={compact}
      className={className}
      {...paywallProps}
    />
  );
}
