const TOUR_COMPLETED_PREFIX = "smart-score-onboarding-tour-v1";
export const TOUR_PENDING_KEY = "smart-score-pending-tour";

export function tourStorageKey(userId) {
  return `${TOUR_COMPLETED_PREFIX}-${userId}`;
}

export function hasCompletedTour(userId) {
  if (!userId) return true;
  try {
    return localStorage.getItem(tourStorageKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function markTourCompleted(userId) {
  if (!userId) return;
  try {
    localStorage.setItem(tourStorageKey(userId), "1");
    sessionStorage.removeItem(TOUR_PENDING_KEY);
  } catch {
    // ignore storage failures
  }
}

export function clearTourCompleted(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(tourStorageKey(userId));
  } catch {
    // ignore storage failures
  }
}

export function markTourPending() {
  try {
    sessionStorage.setItem(TOUR_PENDING_KEY, "1");
  } catch {
    // ignore storage failures
  }
}

export function hasPendingTour() {
  try {
    return sessionStorage.getItem(TOUR_PENDING_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearPendingTour() {
  try {
    sessionStorage.removeItem(TOUR_PENDING_KEY);
  } catch {
    // ignore storage failures
  }
}

export function isMobileViewport() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}
