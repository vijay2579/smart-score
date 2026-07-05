const STORAGE_PREFIX = "smart-score-rating-dismissed";

export const RATING_MIN_ACCOUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const RATING_REMIND_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

function storageKey(userId) {
  return `${STORAGE_PREFIX}-${userId}`;
}

export function readRatingDismissedAt(userId) {
  if (!userId) return null;
  const raw = localStorage.getItem(storageKey(userId));
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function writeRatingDismissedAt(userId) {
  if (!userId) return;
  localStorage.setItem(storageKey(userId), String(Date.now()));
}

export function clearRatingDismissedAt(userId) {
  if (!userId) return;
  localStorage.removeItem(storageKey(userId));
}

export function getAccountAgeMs(user) {
  const createdAt = user?.created_at;
  if (!createdAt) return 0;
  const signedUpAt = new Date(createdAt).getTime();
  if (!Number.isFinite(signedUpAt)) return 0;
  return Date.now() - signedUpAt;
}

export function shouldShowAppRatingPrompt({
  userId,
  user,
  hasRated,
  dismissedAt,
  profileComplete = true,
  isAdmin = false,
  tourActive = false,
}) {
  if (!userId || !user || !profileComplete || isAdmin || hasRated || tourActive) {
    return false;
  }

  if (getAccountAgeMs(user) < RATING_MIN_ACCOUNT_AGE_MS) {
    return false;
  }

  if (!dismissedAt) return true;
  return Date.now() - dismissedAt >= RATING_REMIND_AFTER_MS;
}
