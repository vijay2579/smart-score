import { formatPaperLabel } from "./examVariant";

export function formatLatestPaperLabel(latestPaper) {
  if (!latestPaper) return "the latest exam";
  return formatPaperLabel(latestPaper);
}

export function isPredictionAiGenerating(analysis) {
  return analysis?.ai_status === "generating";
}

export function isPredictionAiReady(analysis) {
  return analysis?.ai_status === "ready" && Boolean(analysis?.ai_summary);
}

export function isPredictionAiFailed(analysis) {
  return analysis?.ai_status === "failed";
}

export function isPredictionAiIdle(analysis) {
  return !analysis?.ai_status || analysis.ai_status === "idle";
}

/** At least required_prior_papers completed exams before the latest sitting (admin default: 4 prior → 5 total). */
export function meetsPredictionPaperThreshold(analysis) {
  if (!analysis?.latest_paper) return false;
  const requiredPrior = Number(analysis.required_prior_papers ?? 4);
  const priorCount = Number(analysis.prior_paper_count ?? 0);
  return priorCount >= requiredPrior;
}

/** Generate is available to everyone above the paper threshold; regenerate only for admins. */
export function shouldShowPredictionGenerateButton(analysis, { isAdmin = false } = {}) {
  if (!meetsPredictionPaperThreshold(analysis)) return false;
  if (isPredictionAiReady(analysis)) return isAdmin;
  return true;
}

export function getStudyDepthTiers(analysis) {
  return resolveStudyDepthReport(analysis).tiers;
}

export function getStudyDepthTier(analysis, studyQuestionCount) {
  return getStudyDepthTiers(analysis).find((tier) => tier.study_question_count === studyQuestionCount) ?? null;
}

export function isStudyDepthAiEnhanced(analysis) {
  return Boolean(resolveStudyDepthReport(analysis).ai_enhanced);
}

export const STUDY_DEPTH_COUNTS = [20, 30, 40];

/** VTU papers print 100 or 200 max; summing every sub-part over-counts optional/alternate rows. */
const STANDARD_EXAM_MAX_MARKS = [100, 200];
const EXAM_MAX_SNAP_TOLERANCE = 15;

export function resolveExamMaxMarks(rawTotal) {
  const total = Number(rawTotal);
  if (!Number.isFinite(total) || total <= 0) return 0;
  const snap = STANDARD_EXAM_MAX_MARKS.find((max) => Math.abs(total - max) <= EXAM_MAX_SNAP_TOLERANCE);
  return snap ?? total;
}

function normalizeStudyDepthReport(report) {
  if (!report) return report;
  const rawTotal = Number(report.total_marks ?? 0);
  const maxMarks = resolveExamMaxMarks(rawTotal);
  if (!maxMarks || maxMarks === rawTotal) return report;

  const tiers = (report.tiers ?? []).map((tier) => ({
    ...tier,
    marks_rate:
      maxMarks > 0
        ? Math.round((Number(tier.covered_marks ?? 0) / maxMarks) * 100)
        : tier.marks_rate,
  }));

  return {
    ...report,
    total_marks: maxMarks,
    raw_total_marks: rawTotal,
    tiers,
  };
}

function normalizeRankedQuestion(question) {
  return {
    id: question.id ?? question.question_id,
    topic_id: question.topic_id ?? null,
    topic_name: question.topic_name ?? null,
    marks: Number(question.marks ?? 0),
    prior_appearance_count: Number(question.prior_appearance_count ?? question.occurrence_count ?? 0),
    question_text: question.question_text ?? "",
  };
}

export function getRankedPriorQuestions(analysis) {
  const merged = new Map();

  for (const source of [
    ...(analysis?.ranked_prior_questions ?? []),
    ...(analysis?.prior_repeat_pool ?? []),
    ...(analysis?.predicted_questions ?? []),
  ]) {
    const row = normalizeRankedQuestion(source);
    if (!row.id) continue;
    const existing = merged.get(String(row.id));
    if (!existing || row.prior_appearance_count > existing.prior_appearance_count) {
      merged.set(String(row.id), row);
    }
  }

  return [...merged.values()].sort(
    (a, b) =>
      b.prior_appearance_count - a.prior_appearance_count
      || b.marks - a.marks
      || a.question_text.localeCompare(b.question_text),
  );
}

export function getRepeatBankSize(analysis) {
  const ranked = getRankedPriorQuestions(analysis);
  if (ranked.length > 0) return ranked.length;
  return analysis?.exam_snapshot?.distinct_repeat_questions ?? 0;
}

function latestExamQuestions(analysis) {
  return analysis?.latest_exam_questions ?? [];
}

function latestQuestionMatchesPool(question, pool) {
  const poolIds = new Set(pool.map((row) => String(row.id)));
  const poolTopicIds = new Set(pool.map((row) => String(row.topic_id)).filter((id) => id && id !== "null"));
  const poolTopicNames = new Set(pool.map((row) => row.topic_name).filter(Boolean));

  if (poolIds.has(String(question.id))) return true;
  if (question.topic_id && poolTopicIds.has(String(question.topic_id))) return true;
  if (question.topic_name && poolTopicNames.has(question.topic_name)) return true;
  if (question.was_predicted && poolIds.has(String(question.id))) return true;
  return false;
}

function buildTierFromPool(pool, latestQuestions, studyQuestionCount, totalMarks, totalQuestions) {
  const poolMarks = pool.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const poolTopics = new Set(pool.map((row) => row.topic_id ?? row.topic_name).filter(Boolean));

  let coveredMarks = 0;
  let coveredQuestions = 0;
  const coveredTopicIds = new Set();

  for (const question of latestQuestions) {
    if (!latestQuestionMatchesPool(question, pool)) continue;
    coveredMarks += Number(question.marks ?? 0);
    coveredQuestions += 1;
    if (question.topic_id ?? question.topic_name) {
      coveredTopicIds.add(String(question.topic_id ?? question.topic_name));
    }
  }

  return {
    study_question_count: studyQuestionCount,
    pool_questions: pool.length,
    pool_marks: poolMarks,
    avg_repeat_count: pool.length
      ? Math.round((pool.reduce((sum, row) => sum + row.prior_appearance_count, 0) / pool.length) * 10) / 10
      : 0,
    pool_topics: poolTopics.size,
    exam_topics_covered: coveredTopicIds.size,
    covered_marks: coveredMarks,
    covered_questions: coveredQuestions,
    marks_rate: totalMarks > 0 ? Math.round((coveredMarks / totalMarks) * 100) : 0,
    question_rate: totalQuestions > 0 ? Math.round((coveredQuestions / totalQuestions) * 100) : 0,
  };
}

function enrichTierMarginals(tiers) {
  return tiers.map((tier, index) => {
    const previous = index > 0 ? tiers[index - 1] : null;
    return {
      ...tier,
      marginal_marks: Math.max(0, tier.covered_marks - (previous?.covered_marks ?? 0)),
      marginal_questions: Math.max(0, tier.pool_questions - (previous?.pool_questions ?? 0)),
    };
  });
}

export function computeStudyDepthReport(analysis) {
  const ranked = getRankedPriorQuestions(analysis);
  const latestQuestions = latestExamQuestions(analysis);
  const rawTotalMarks = analysis?.study_depth_report?.total_marks ?? analysis?.latest_exam?.total_marks ?? 0;
  const totalMarks = resolveExamMaxMarks(rawTotalMarks);
  const totalQuestions = analysis?.study_depth_report?.total_questions ?? analysis?.latest_exam?.question_count ?? latestQuestions.length;

  const tiers = enrichTierMarginals(
    STUDY_DEPTH_COUNTS.map((count) => {
      const pool = ranked.slice(0, Math.min(count, ranked.length));
      return buildTierFromPool(pool, latestQuestions, count, totalMarks, totalQuestions);
    }),
  );

  return normalizeStudyDepthReport({
    total_marks: totalMarks,
    raw_total_marks: rawTotalMarks !== totalMarks ? rawTotalMarks : undefined,
    total_questions: totalQuestions,
    repeat_bank_size: ranked.length,
    tiers,
    computed_client_side: true,
    ai_enhanced: Boolean(analysis?.study_depth_report?.ai_enhanced),
  });
}

function serverTiersLookUsable(tiers, rankedSize) {
  if (!Array.isArray(tiers) || tiers.length === 0) return false;
  const hasCoverage = tiers.some((tier) => (tier.covered_marks ?? 0) > 0 || (tier.pool_marks ?? 0) > 0);
  if (hasCoverage) return true;
  return rankedSize === 0;
}

export function resolveStudyDepthReport(analysis) {
  const rankedSize = getRankedPriorQuestions(analysis).length;
  const serverReport = analysis?.study_depth_report;
  const serverTiers = enrichTierMarginals(serverReport?.tiers ?? []);

  if (serverReport && serverTiersLookUsable(serverTiers, rankedSize)) {
    return normalizeStudyDepthReport({
      ...serverReport,
      tiers: serverTiers,
      repeat_bank_size: serverReport.repeat_bank_size ?? getRepeatBankSize(analysis),
      ai_enhanced: Boolean(serverReport.ai_enhanced),
      computed_client_side: false,
    });
  }

  return computeStudyDepthReport(analysis);
}

export function buildStudyDepthChartData(analysis) {
  const report = resolveStudyDepthReport(analysis);
  return report.tiers.map((tier) => ({
    label: `Top ${tier.study_question_count}`,
    studyCount: tier.study_question_count,
    coveredMarks: tier.covered_marks,
    poolMarks: tier.pool_marks,
    marksRate: tier.marks_rate,
    marginalMarks: tier.marginal_marks ?? 0,
  }));
}

export function buildStudyDepthInsights(analysis) {
  const report = resolveStudyDepthReport(analysis);
  const tiers = report.tiers;
  if (tiers.length === 0) return [];

  const bestValue = [...tiers].sort((a, b) => {
    const aEff = a.pool_questions > 0 ? a.covered_marks / a.pool_questions : 0;
    const bEff = b.pool_questions > 0 ? b.covered_marks / b.pool_questions : 0;
    return bEff - aEff;
  })[0];

  const tier20 = tiers.find((tier) => tier.study_question_count === 20);
  const tier40 = tiers.find((tier) => tier.study_question_count === 40);
  const insights = [];

  if (bestValue) {
    insights.push({
      tone: "violet",
      title: "Best effort-to-payoff",
      copy: `Top ${bestValue.study_question_count} repeats give about ${bestValue.covered_marks}/${report.total_marks} marks on the latest paper (${bestValue.marks_rate}%).`,
    });
  }

  if (tier20 && tier40 && tier40.marginal_marks > 0) {
    insights.push({
      tone: "blue",
      title: "Stretch goal",
      copy: `Going from 20 to 40 repeats adds about ${tier40.covered_marks - tier20.covered_marks} more marks of coverage for ${tier40.marginal_questions} extra questions.`,
    });
  }

  if (tier20?.pool_topics) {
    insights.push({
      tone: "green",
      title: "Topic spread",
      copy: `Top 20 repeats span ${tier20.pool_topics} topics and touch ${tier20.exam_topics_covered} topics that appeared on the latest exam.`,
    });
  }

  return insights;
}

export function buildPreparednessHeadline({ preparedness, latestPaper, ai_status: aiStatus, ai_headline: aiHeadline }) {
  if (aiStatus === "ready" && aiHeadline) return aiHeadline;

  const examLabel = formatLatestPaperLabel(latestPaper);
  const tier20 = preparedness?.tier_20_marks;
  const totalMarks = preparedness?.total_marks ?? 0;

  if (tier20 != null && totalMarks > 0) {
    return `If you had revised the top 20 repeat questions before ${examLabel}, you could have been ready for about ${tier20}/${totalMarks} marks on that paper.`;
  }

  const preparedMarks = preparedness?.prepared_marks ?? 0;
  const marksRate = preparedness?.marks_rate ?? 0;

  if (totalMarks <= 0) {
    return `Smart Score already had past-paper data before ${examLabel}.`;
  }

  return `If you had used Smart Score before ${examLabel}, you could have been ready for about ${preparedMarks}/${totalMarks} marks (${marksRate}%) from data we already had.`;
}

export function buildPreparednessSummary(analysis) {
  if (isPredictionAiReady(analysis) && analysis.ai_summary) {
    return analysis.ai_summary;
  }

  const examLabel = formatLatestPaperLabel(analysis?.latest_paper);
  const priorCount = analysis?.prior_paper_count ?? 0;
  const tier30 = resolveStudyDepthReport(analysis).tiers.find((tier) => tier.study_question_count === 30);

  if (tier30) {
    return `Built from ${priorCount} past papers before ${examLabel}. Study-depth estimates use the most repeated questions from that window only.`;
  }

  return `Built from ${priorCount} past papers before ${examLabel}. Rankings use only data that existed before that sitting.`;
}

export function enrichPreparednessDisplay(analysis) {
  const preparedness = { ...(analysis?.preparedness ?? {}) };
  const report = resolveStudyDepthReport(analysis);
  const tier20 = report.tiers.find((tier) => tier.study_question_count === 20);
  const tier40 = report.tiers.find((tier) => tier.study_question_count === 40);

  if (tier20) {
    preparedness.tier_20_marks = tier20.covered_marks;
    preparedness.tier_20_rate = tier20.marks_rate;
  }
  if (tier40) {
    preparedness.tier_40_marks = tier40.covered_marks;
    preparedness.tier_40_rate = tier40.marks_rate;
  }

  return preparedness;
}

export function buildEligibilityMessage(analysis) {
  if (!analysis || analysis.eligible) return null;

  const required = analysis.required_prior_papers ?? 4;
  const prior = analysis.prior_paper_count ?? 0;

  if (analysis.reason === "no_latest_paper") {
    return "No completed exam papers are available for this subject yet.";
  }

  return `Prediction analysis needs at least ${required} past papers before the latest exam. This subject currently has ${prior}. Upload or process more papers to unlock this view.`;
}

export function buildPredictionAnalysisErrorMessage(error) {
  const code = error?.code ?? "";
  const message = String(error?.message ?? "");
  const details = String(error?.details ?? "");

  if (
    code === "PGRST202" ||
    message.includes("404") ||
    details.includes("get_prediction_retrospective_analysis") ||
    message.includes("prediction-retrospective-report")
  ) {
    return "Prediction Analysis is not set up yet. Run the updated SQL from supabase/schema/01_schema.sql and supabase/schema/02_permissions.sql, deploy the prediction-retrospective-report Edge Function, then reload this page.";
  }

  if (message.includes("GEMINI_API_KEY")) {
    return "AI report is not configured on the server yet. Ask an admin to set GEMINI_API_KEY for Edge Functions.";
  }

  return "Could not load prediction analysis for this subject.";
}

export function predictedQuestionsOnLatest(predictedQuestions = []) {
  return predictedQuestions.filter((question) => question.appeared_on_latest_exam);
}

function buildPriorQuestionLookup(analysis) {
  const merged = new Map();
  for (const source of [
    ...(analysis?.ranked_prior_questions ?? []),
    ...(analysis?.prior_repeat_pool ?? []),
    ...(analysis?.predicted_questions ?? []),
  ]) {
    const id = source?.id ?? source?.question_id;
    if (!id) continue;
    merged.set(String(id), source);
  }
  return merged;
}

function getStudyTierFromRepeatRank(repeatRank) {
  if (repeatRank == null || repeatRank > 40) return null;
  if (repeatRank <= 20) return 20;
  if (repeatRank <= 30) return 30;
  return 40;
}

function getRepeatRankForQuestion(analysis, questionId) {
  const ranked = analysis?.ranked_prior_questions ?? [];
  const row = ranked.find((item) => String(item.id) === String(questionId));
  return row?.repeat_rank ?? null;
}

/** Latest-exam questions matched to prior repeats (0.93 stats + AI). Keys are latest question ids. */
export function getLatestExamRepeatHits(analysis) {
  const priorById = buildPriorQuestionLookup(analysis);

  return (analysis?.latest_exam_questions ?? [])
    .filter((question) => question.was_predicted || question.ai_prepared)
    .map((question) => {
      const priorId =
        question.ai_matched_prior_question_id
        ?? question.matched_prior_question_id
        ?? question.id;
      const prior = priorById.get(String(priorId));
      const repeatRank = getRepeatRankForQuestion(analysis, priorId) ?? getRepeatRankForQuestion(analysis, question.id);

      return {
        id: question.id,
        marks: question.marks,
        topic_name: question.topic_name,
        prior_appearance_count:
          prior?.prior_appearance_count
          ?? question.matched_prior_appearance_count
          ?? 1,
        study_tier: getStudyTierFromRepeatRank(repeatRank),
        repeat_rank: repeatRank,
        ai_prepared: Boolean(question.ai_prepared),
        stats_prepared: Boolean(question.stats_prepared ?? question.was_predicted),
      };
    });
}

export function aiPreparedQuestionsOnLatest(latestExamQuestions = []) {
  return latestExamQuestions.filter((question) => question.ai_prepared || question.was_predicted);
}
