import {
  getLatestExamRepeatHits,
  getPredictionReportExamLabel,
  getShortlistHitsOnLatest,
  resolveLatestPaperTotalMarks,
} from "./predictionAnalysis";

export const PREDICTED_EXAM_MIN_COMPLETED_PAPERS = 5;
export const PREDICTED_SHORTLIST_SIZE = 40;

export { getShortlistHitsOnLatest, getShortlistHitIdSet } from "./predictionAnalysis";

export function hasEnoughDataForPredictedExam(completedPaperCount) {
  return Number(completedPaperCount) >= PREDICTED_EXAM_MIN_COMPLETED_PAPERS;
}

export function buildPredictedExamInsufficientDataMessage(completedPaperCount) {
  const count = Number(completedPaperCount) || 0;

  if (count === 0) {
    return "We don't have enough past paper data to show predictions for this subject yet. We'll add them as soon as exam papers are available.";
  }

  if (count < PREDICTED_EXAM_MIN_COMPLETED_PAPERS) {
    return `We need at least ${PREDICTED_EXAM_MIN_COMPLETED_PAPERS} past papers before we can show predictions here (${count} available so far). We'll add them as soon as more papers are processed.`;
  }

  return null;
}

/** e.g. totalContext: "out of 200 marks including optional marks" */
export function buildPredictedProofMarksContext(hitMarks, totalMarks) {
  const marks = Number(hitMarks);
  const total = Number(totalMarks);
  if (!Number.isFinite(marks) || marks < 0) {
    return { marksLabel: "0 marks", totalContext: null };
  }

  const marksLabel = `${marks} mark${marks === 1 ? "" : "s"}`;
  if (!Number.isFinite(total) || total <= 0) {
    return { marksLabel, totalContext: null };
  }

  return {
    marksLabel,
    totalContext: `out of ${total} marks including optional marks`,
  };
}

/** Shared shortlist proof numbers — prepared repeats linked to the shortlist pool. */
export function buildTop40ShortlistSummary(analysis, shortlistSize = PREDICTED_SHORTLIST_SIZE) {
  if (!analysis) return null;

  const examLabel = getPredictionReportExamLabel(analysis);
  const totalMarks = resolveLatestPaperTotalMarks(analysis);
  const shortlistHits = getShortlistHitsOnLatest(analysis, shortlistSize);
  const allRepeatHits = getLatestExamRepeatHits(analysis);
  const hitCount = shortlistHits.length;
  const hitMarks = shortlistHits.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const hitRate = totalMarks > 0 && hitMarks > 0 ? Math.round((hitMarks / totalMarks) * 100) : 0;
  const marksContext = buildPredictedProofMarksContext(hitMarks, totalMarks);
  const allRepeatMarks = allRepeatHits.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);

  return {
    shortlistSize,
    examLabel,
    hitCount,
    hitMarks,
    totalMarks,
    hitRate,
    marksContext,
    allRepeatHitCount: allRepeatHits.length,
    allRepeatMarks,
    hasProof: hitCount > 0 || hitMarks > 0,
  };
}
