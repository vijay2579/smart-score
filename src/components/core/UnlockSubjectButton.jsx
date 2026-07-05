import AppButton from "./AppButton";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { useSubjectAccess } from "../../hooks/useSubjectAccess";
import { useUpgradeModal } from "../../context/UpgradeModalContext";

// A drop-in CTA for anywhere a locked subject's limits show through —
// the paper archive's truncated picker, the header — so students are
// never more than a click from checkout no matter where they hit a
// wall. Reads the globally selected subject (see
// SelectedSubjectContext) instead of taking one as a prop, so it can
// be dropped into layout chrome like Header with zero plumbing.
// Clicking it opens the single shared SubjectUpgradeModal (see
// UpgradeModalProvider) with this subject pre-added to the cart, so
// checkout always looks and behaves the same no matter where it was
// triggered from. Renders nothing once there's no subject selected,
// or that subject isn't actually paid-and-locked (including whenever
// `paymentsEnabled` is off, since every subject reads as unlocked then),
// or the signed-in user is an admin — admins have unrestricted access
// everywhere and never need to see a purchase CTA.
export default function UnlockSubjectButton({ className = "", children = "Unlock" }) {
  const { profile } = useAuth();
  const { subject } = useSelectedSubject();
  const { isPaidSubject, hasAccess, isLoading } = useSubjectAccess(subject?.id);
  const { openUpgradeModal } = useUpgradeModal();

  const isLocked = isPaidSubject && !hasAccess;
  if (!subject || isLoading || !isLocked || profile?.is_admin) return null;

  return (
    <AppButton type="button" variant="primary" size="xs" className={className} onClick={() => openUpgradeModal(subject)}>
      {children}
    </AppButton>
  );
}
