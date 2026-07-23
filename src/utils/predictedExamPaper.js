import {
  getLatestExamRepeatHits,
  getMustPrepareShortlistPool,
  getPredictionReportExamLabel,
  getShortlistHitsOnLatest,
  resolveLatestPaperTotalMarks,
} from "./predictionAnalysis";

const PREDICTED_EXAM_MIN_COMPLETED_PAPERS = 5;
export const PREDICTED_SHORTLIST_SIZE = 40;

export { getShortlistHitIdSet } from "./predictionAnalysis";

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

/** e.g. totalContext: "out of 200 Marks including optional Marks" */
function buildPredictedProofMarksContext(hitMarks, totalMarks) {
  const marks = Number(hitMarks);
  const total = Number(totalMarks);
  if (!Number.isFinite(marks) || marks < 0) {
    return { marksLabel: "0 Marks", totalContext: null };
  }

  const marksLabel = `${marks} Marks`;
  if (!Number.isFinite(total) || total <= 0) {
    return { marksLabel, totalContext: null };
  }

  return {
    marksLabel,
    totalContext: `out of ${total} Marks including optional Marks`,
  };
}

/** Shared shortlist proof numbers — prepared repeats linked to the shortlist pool. */
export function buildMustPrepareQuestionsFromAnalysis(analysis, shortlistSize = PREDICTED_SHORTLIST_SIZE) {
  if (!analysis) return [];

  return getMustPrepareShortlistPool(analysis, shortlistSize)
    .map((row) => ({
      id: row.id ?? row.question_id,
      subject_id: analysis.subject_id ?? null,
      question_text: row.question_text ?? "",
      content: row.content ?? null,
      marks: row.marks ?? null,
      occurrence_count: Number(row.prior_appearance_count ?? row.occurrence_count ?? 0),
      topic_name: row.topic_name ?? "",
      difficulty: row.difficulty ?? null,
      question_type: row.question_type ?? null,
    }))
    .filter((question) => question.id);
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

/**
 * Rebuild the analysis shape the shortlist proof helpers need from a cached
 * report (stats_analysis + ai_report.latestQuestions). Same merge rule as the
 * prediction-retrospective-report edge function for was_predicted / matched prior.
 */
export function hydratePredictionProofAnalysis(proof) {
  if (!proof || typeof proof !== "object") return null;

  const aiById = new Map(
    (Array.isArray(proof.ai_latest_questions) ? proof.ai_latest_questions : []).map((row) => [
      String(row.questionId),
      row,
    ]),
  );

  const latestExamQuestions = (Array.isArray(proof.latest_exam_questions) ? proof.latest_exam_questions : []).map(
    (question) => {
      const ai = aiById.get(String(question.id));
      const aiPrepared = Boolean(ai?.prepared);
      const matchedPriorId =
        (typeof ai?.matchedPriorQuestionId === "string" && ai.matchedPriorQuestionId)
        || question.matched_prior_question_id
        || null;

      return {
        ...question,
        was_predicted: Boolean(question.was_predicted) || aiPrepared,
        ai_prepared: aiPrepared,
        ai_matched_prior_question_id: matchedPriorId,
        matched_prior_question_id: matchedPriorId,
      };
    },
  );

  return {
    ranked_prior_questions: proof.ranked_prior_questions ?? [],
    predicted_questions: proof.predicted_questions ?? [],
    prior_repeat_pool: proof.prior_repeat_pool ?? [],
    latest_exam_questions: latestExamQuestions,
    latest_exam: proof.latest_exam ?? null,
    study_depth_report: proof.study_depth_report ?? null,
    latest_paper: proof.latest_paper ?? null,
  };
}

/** Marks-covered % from a cached report — same number as Prediction Confidence Note. */
export function buildShortlistMarksHitFromCachedProof(proof, shortlistSize = PREDICTED_SHORTLIST_SIZE) {
  const analysis = hydratePredictionProofAnalysis(proof);
  if (!analysis) return null;
  return buildTop40ShortlistSummary(analysis, shortlistSize);
}
