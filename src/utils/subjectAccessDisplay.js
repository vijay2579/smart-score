/** Paid subject without an active unlock — client-side preview mode. */
export function isSubjectPreviewLocked({ isPaidSubject = false, hasAccess = true } = {}) {
  return Boolean(isPaidSubject && !hasAccess);
}

/** Show unlock CTA whenever the subject is locked and there is preview content. */
export function shouldShowLockedSubjectPaywall(isLocked, hasPreviewContent = true) {
  return Boolean(isLocked && hasPreviewContent);
}
