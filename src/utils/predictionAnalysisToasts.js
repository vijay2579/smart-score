const toastedKeys = new Set();
const activeGenerationSessions = new Set();

export function beginPredictionGenerationSession(subjectId) {
  if (!subjectId) return;
  activeGenerationSessions.add(subjectId);
}

export function endPredictionGenerationSession(subjectId) {
  if (!subjectId) return;
  activeGenerationSessions.delete(subjectId);
}

export function hasPredictionGenerationSession(subjectId) {
  return Boolean(subjectId && activeGenerationSessions.has(subjectId));
}

export function clearPredictionReportToasts(subjectId) {
  if (!subjectId) return;
  for (const key of [...toastedKeys]) {
    if (key.startsWith(`${subjectId}:`)) toastedKeys.delete(key);
  }
}

export function toastPredictionReportOutcome(subjectId, outcome, showToast, message, type = "success") {
  if (!subjectId || !message || !showToast) return;
  const key = `${subjectId}:${outcome}`;
  if (toastedKeys.has(key)) return;
  toastedKeys.add(key);
  showToast(message, { type, duration: type === "error" ? 5500 : 4500 });
}
