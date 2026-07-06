import { useAuth } from "../context/AuthContext";
import { useLecturerSettings } from "../context/LecturerSettingsContext";
import { hasLecturerAccount } from "../lib/lecturerAccount";
import { lecturerSubjectAccessGranted } from "../lib/lecturerSubjectAccess";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import {
  useGetMyLecturerPublishedCountQuery,
  useGetMyLecturerSubjectsQuery,
  useGetSubjectAccessQuery,
  useGetSubjectPricingQuery,
} from "../store/contentApi";

// Free-preview limits and the payments master switch are stored in
// paywall_settings (admin → Settings) and exposed via PaywallSettingsContext.
// Enforced client-side only (see SubjectPaywall) — a deliberate v1 tradeoff.
//
// Lecturers unlock full browse access on their specializations when verified+active,
// or earlier via published answer count (see lecturer_settings).
//
// A subject with no `subject_pricing` row is treated as free — lets
// pricing be rolled out subject-by-subject without breaking every
// other subject that hasn't been priced yet. With payments disabled,
// that "free" behavior applies unconditionally to every subject.
export function useSubjectAccess(subjectId) {
  const { profile, lecturer } = useAuth();
  const userId = profile?.id;
  const isAdmin = Boolean(profile?.is_admin);
  const isLecturer = hasLecturerAccount(lecturer);
  const { paymentsEnabled, isLoading: settingsLoading } = usePaywallSettings();
  const { publishedAnswersForFullAccess } = useLecturerSettings();

  const { data: pricing, isFetching: isPricingLoading } = useGetSubjectPricingQuery(subjectId, {
    skip: !subjectId || !paymentsEnabled || isAdmin,
  });
  const isPaidSubject = paymentsEnabled && Boolean(pricing);

  const { data: access, isFetching: isAccessLoading } = useGetSubjectAccessQuery(
    { subjectId, userId },
    { skip: !subjectId || !userId || !isPaidSubject || isAdmin },
  );

  const { data: publishedCount = 0, isFetching: publishedCountLoading } = useGetMyLecturerPublishedCountQuery(
    userId,
    { skip: !userId || !isLecturer },
  );

  const { data: lecturerSubjects = [], isFetching: lecturerSubjectsLoading } = useGetMyLecturerSubjectsQuery(
    userId,
    { skip: !userId || !isLecturer || !subjectId },
  );

  const lecturerHasFullAccess = lecturerSubjectAccessGranted({
    lecturer,
    lecturerSubjects,
    subjectId,
    publishedCount,
    threshold: publishedAnswersForFullAccess,
  });

  return {
    hasAccess: isAdmin || !isPaidSubject || Boolean(access?.active) || lecturerHasFullAccess,
    isPaidSubject,
    paymentsEnabled,
    expiresAt: access?.expiresAt ?? null,
    pricing,
    lecturerHasFullAccess,
    lecturerPublishedCount: publishedCount,
    lecturerAccessThreshold: publishedAnswersForFullAccess,
    isLoading:
      !isAdmin &&
      paymentsEnabled &&
      (settingsLoading ||
        isPricingLoading ||
        (isPaidSubject && isAccessLoading) ||
        (isLecturer && subjectId && (publishedCountLoading || lecturerSubjectsLoading))),
  };
}
