import { useAuth } from "../context/AuthContext";
import { useGetSubjectAccessQuery, useGetSubjectPricingQuery } from "../store/contentApi";
import paywallLimits from "../config/paywallLimits.json";

// All free-preview limits live in one JSON file (src/config/paywallLimits.json)
// so they can be tuned without touching component code:
//   - paymentsEnabled: master switch. `false` makes everything fully
//     unlocked everywhere — no free-preview caps, no paywalls, as if
//     every subject were free — useful before Razorpay is actually
//     wired up / pricing has been seeded. Flip to `true` once
//     payments are ready to go live; no other code changes needed.
//   - freeQuestionLimit: cap for a flat, ungrouped question list (Top
//     Questions) and for a single drilled-into section (a Paper
//     Archive paper).
//   - freeTopicsCount / freeKeywordsCount: how many rows in the
//     Topics/Keywords accordions can be expanded at all before a
//     subject is unlocked — everything past this rank is fully
//     locked, not just its questions.
//   - freeQuestionsPerSection: cap on questions shown inside one of
//     those unlockable topic/keyword rows.
//   - freePapersCount: how many of the most recent papers show up in
//     the Paper Archive's paper picker before a subject is unlocked —
//     older papers are excluded from the search entirely, not just
//     their questions.
// Enforced client-side only (see SubjectPaywall) — a deliberate v1
// tradeoff, same trust model as the non-downloadable PDF viewer,
// rather than a hard server-side lock.
export const PAYMENTS_ENABLED = paywallLimits.paymentsEnabled;
export const FREE_QUESTION_LIMIT = paywallLimits.freeQuestionLimit;
export const FREE_TOPICS_COUNT = paywallLimits.freeTopicsCount;
export const FREE_KEYWORDS_COUNT = paywallLimits.freeKeywordsCount;
export const FREE_QUESTIONS_PER_SECTION = paywallLimits.freeQuestionsPerSection;
export const FREE_PAPERS_COUNT = paywallLimits.freePapersCount;

// A subject with no `subject_pricing` row is treated as free — lets
// pricing be rolled out subject-by-subject without breaking every
// other subject that hasn't been priced yet. With `paymentsEnabled`
// off, that "free" behavior applies unconditionally to every subject
// — the pricing/subscription queries aren't even made.
export function useSubjectAccess(subjectId) {
  const { profile } = useAuth();
  const userId = profile?.id;
  const isAdmin = Boolean(profile?.is_admin);

  const { data: pricing, isFetching: isPricingLoading } = useGetSubjectPricingQuery(subjectId, {
    skip: !subjectId || !PAYMENTS_ENABLED || isAdmin,
  });
  const isPaidSubject = PAYMENTS_ENABLED && Boolean(pricing);

  const { data: access, isFetching: isAccessLoading } = useGetSubjectAccessQuery(
    { subjectId, userId },
    { skip: !subjectId || !userId || !isPaidSubject || isAdmin },
  );

  return {
    // Admins get full, unrestricted access everywhere — independent of
    // `paymentsEnabled` and of whether the subject is actually paid —
    // since they never need to buy anything.
    hasAccess: isAdmin || !isPaidSubject || Boolean(access?.active),
    isPaidSubject,
    paymentsEnabled: PAYMENTS_ENABLED,
    expiresAt: access?.expiresAt ?? null,
    pricing,
    isLoading: !isAdmin && PAYMENTS_ENABLED && (isPricingLoading || (isPaidSubject && isAccessLoading)),
  };
}
