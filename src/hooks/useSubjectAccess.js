import { useAuth } from "../context/AuthContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import { useGetSubjectAccessQuery, useGetSubjectPricingQuery } from "../store/contentApi";

// Free-preview limits and the payments master switch are stored in
// paywall_settings (admin → Settings) and exposed via PaywallSettingsContext.
// Enforced client-side only (see SubjectPaywall) — a deliberate v1 tradeoff.
//
// A subject with no `subject_pricing` row is treated as free — lets
// pricing be rolled out subject-by-subject without breaking every
// other subject that hasn't been priced yet. With payments disabled,
// that "free" behavior applies unconditionally to every subject.
export function useSubjectAccess(subjectId) {
  const { profile } = useAuth();
  const userId = profile?.id;
  const isAdmin = Boolean(profile?.is_admin);
  const { paymentsEnabled, isLoading: settingsLoading } = usePaywallSettings();

  const { data: pricing, isFetching: isPricingLoading } = useGetSubjectPricingQuery(subjectId, {
    skip: !subjectId || !paymentsEnabled || isAdmin,
  });
  const isPaidSubject = paymentsEnabled && Boolean(pricing);

  const { data: access, isFetching: isAccessLoading, isError: accessError, refetch: refetchAccess } = useGetSubjectAccessQuery(
    { subjectId, userId },
    { skip: !subjectId || !userId || !isPaidSubject || isAdmin },
  );

  return {
    hasAccess: isAdmin || !isPaidSubject || Boolean(access?.active),
    isPaidSubject,
    paymentsEnabled,
    expiresAt: access?.expiresAt ?? null,
    pricing,
    // Fail-closed: a failed access lookup never grants access; surface it so
    // the UI can offer a retry instead of silently showing the paywall.
    isError: !isAdmin && isPaidSubject && Boolean(accessError),
    refetch: refetchAccess,
    isLoading:
      !isAdmin &&
      paymentsEnabled &&
      (settingsLoading || isPricingLoading || (isPaidSubject && isAccessLoading)),
  };
}
