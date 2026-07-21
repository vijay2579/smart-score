export const PREDICTION_GENERATING_COUNTDOWN_SECONDS = 120;

const STORAGE_PREFIX = "smart-score:prediction-generating:";

function storageKey(subjectId) {
  return `${STORAGE_PREFIX}${subjectId}`;
}

export function markPredictionGeneratingStarted(subjectId, startedAtMs = Date.now()) {
  if (!subjectId || !Number.isFinite(startedAtMs)) return;
  try {
    localStorage.setItem(storageKey(subjectId), String(startedAtMs));
  } catch {
    // ignore quota / private mode
  }
}

export function clearPredictionGeneratingStarted(subjectId) {
  if (!subjectId) return;
  try {
    localStorage.removeItem(storageKey(subjectId));
  } catch {
    // ignore
  }
}

export function resolvePredictionGeneratingStartedAt(analysis, subjectId) {
  const serverAt = analysis?.report_generated_at;
  if (serverAt) {
    const serverMs = new Date(serverAt).getTime();
    if (Number.isFinite(serverMs)) return serverMs;
  }

  if (!subjectId) return null;

  try {
    const raw = localStorage.getItem(storageKey(subjectId));
    const storedMs = Number(raw);
    if (Number.isFinite(storedMs) && storedMs > 0) return storedMs;
  } catch {
    // ignore
  }

  return null;
}

export function getPredictionGeneratingSecondsLeft(
  startedAtMs,
  totalSeconds = PREDICTION_GENERATING_COUNTDOWN_SECONDS,
) {
  if (!Number.isFinite(startedAtMs)) return totalSeconds;
  const elapsed = Math.floor((Date.now() - startedAtMs) / 1000);
  return Math.max(0, totalSeconds - elapsed);
}

export function isPersistedPredictionGenerating(subjectId) {
  if (!subjectId) return false;
  const startedAtMs = resolvePredictionGeneratingStartedAt(null, subjectId);
  if (!startedAtMs) return false;
  return getPredictionGeneratingSecondsLeft(startedAtMs) > 0;
}
