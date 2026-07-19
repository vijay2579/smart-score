import { formatPaperLabel } from "./examVariant";
import { sortItemsByQuestionNumber } from "./paperQuestions";
import { formatQuestionPreview } from "./questionContent";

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

export function isPredictionReportStale(analysis) {
  return Boolean(analysis?.report_stale);
}

/** Exam sitting the saved AI report was built for (may differ from current latest when stale). */
export function getPredictionReportExamLabel(analysis) {
  const reportPaper = isPredictionReportStale(analysis)
    ? analysis?.report_latest_paper
    : analysis?.latest_paper;
  return formatLatestPaperLabel(reportPaper);
}

export function getPredictionCurrentExamLabel(analysis) {
  return formatLatestPaperLabel(analysis?.current_latest_paper ?? analysis?.latest_paper);
}

/** Client-side paywall: paid subject without unlock sees a preview slice only. */
export function isPredictionPreviewLocked({
  paymentsEnabled = true,
  isPaidSubject = false,
  hasAccess = true,
} = {}) {
  return Boolean(paymentsEnabled && isPaidSubject && !hasAccess);
}

/** Enough RPC/AI data to render the dashboard preview (tiers, confidence note, etc.). */
export function hasPredictionPreviewData(analysis, { requireAiReport = false } = {}) {
  if (!analysis?.eligible) return false;
  if (requireAiReport && !isPredictionAiReady(analysis)) return false;

  return Boolean(
    isPredictionAiReady(analysis) ||
      analysis.study_depth_report?.tiers?.length ||
      analysis.latest_exam?.total_marks ||
      analysis.preparedness?.total_marks,
  );
}

export const PREDICTION_PREVIEW_TIER_LIMIT = 1;
export const PREDICTION_PREVIEW_TILE_LIMIT = 2;

/** True when the server will accept a new generate request (enough past papers, etc.). */
export function canGeneratePredictionReport(analysis) {
  return Boolean(analysis?.eligible) && meetsPredictionPaperThreshold(analysis);
}

/** Show whenever there is no saved report yet (or stale/admin regenerate). */
export function shouldShowPredictionGenerateButton(analysis, { isAdmin = false } = {}) {
  if (!analysis) return false;
  if (isPredictionReportStale(analysis)) return true;
  if (isPredictionAiReady(analysis)) return isAdmin;
  return true;
}

export function isPredictionRegenerateAction(analysis, { isAdmin = false } = {}) {
  if (isPredictionReportStale(analysis)) return true;
  return isAdmin && isPredictionAiReady(analysis);
}

export function buildPredictionStaleReportMessage(analysis) {
  if (!isPredictionReportStale(analysis)) return null;

  const reportLabel = getPredictionReportExamLabel(analysis);
  const currentLabel = getPredictionCurrentExamLabel(analysis);
  return `A newer exam (${currentLabel}) is available. You're viewing the report for ${reportLabel}. Regenerate to analyse the latest paper.`;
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

/** Top-N repeat bank rows in official repeat_rank order (matches SQL study tiers). */
function getStudyPoolByRepeatRank(analysis, limit) {
  const ranked = [...(analysis?.ranked_prior_questions ?? [])]
    .filter((row) => Number(row.repeat_rank) > 0)
    .sort((a, b) => Number(a.repeat_rank) - Number(b.repeat_rank));

  if (ranked.length > 0) {
    return ranked.slice(0, Math.min(limit, ranked.length));
  }

  return getRankedPriorQuestions(analysis).slice(0, limit);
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
  const latestQuestions = latestExamQuestions(analysis);
  const rawTotalMarks = analysis?.study_depth_report?.total_marks ?? analysis?.latest_exam?.total_marks ?? 0;
  const totalMarks = resolveExamMaxMarks(rawTotalMarks);
  const totalQuestions = analysis?.study_depth_report?.total_questions ?? analysis?.latest_exam?.question_count ?? latestQuestions.length;
  const repeatBankSize = (analysis?.ranked_prior_questions ?? []).length || getRankedPriorQuestions(analysis).length;

  const tiers = enrichTierMarginals(
    STUDY_DEPTH_COUNTS.map((count) => {
      const pool = getStudyPoolByRepeatRank(analysis, count);
      return buildTierFromPool(pool, latestQuestions, count, totalMarks, totalQuestions);
    }),
  );

  return normalizeStudyDepthReport({
    total_marks: totalMarks,
    raw_total_marks: rawTotalMarks !== totalMarks ? rawTotalMarks : undefined,
    total_questions: totalQuestions,
    repeat_bank_size: repeatBankSize,
    tiers,
    computed_client_side: true,
    ai_enhanced: Boolean(analysis?.study_depth_report?.ai_enhanced),
  });
}

export function resolveStudyDepthReport(analysis) {
  const computed = computeStudyDepthReport(analysis);
  const serverReport = analysis?.study_depth_report;

  if (!serverReport) return computed;

  return normalizeStudyDepthReport({
    ...computed,
    ai_enhanced: Boolean(serverReport.ai_enhanced),
    computed_client_side: true,
  });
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

export function buildPredictionGenerateDisabledMessage(analysis) {
  if (!analysis || canGeneratePredictionReport(analysis)) return null;
  return (
    buildEligibilityMessage(analysis) ??
    "Generate unlocks once this subject has enough completed past papers."
  );
}

export function buildPredictionViewPaperDisabledMessage(previewLocked = false) {
  if (!previewLocked) return null;
  return "Unlock this subject to open the full latest-paper breakdown with every repeat match.";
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

  if (message.includes("Sign in required")) {
    return "Your session expired or you are not signed in. Sign in again, then reload this page.";
  }

  return "Could not load prediction analysis for this subject.";
}

export function buildPredictionGeneratePromptMessage(
  analysis,
  { generateError, placement = "toolbar" } = {},
) {
  if (!analysis || isPredictionAiReady(analysis)) return null;
  if (!analysis.eligible) return null;

  const examLabel = getPredictionCurrentExamLabel(analysis);
  const actionHint =
    placement === "inline"
      ? "Tap Generate report below"
      : "Click Generate report above";

  if (generateError) {
    return `Report generation failed. ${actionHint} to try again for ${examLabel}.`;
  }

  if (isPredictionAiFailed(analysis)) {
    return `The last report run did not finish successfully. ${actionHint} to run it again for ${examLabel}.`;
  }

  return `No prediction report has been generated for this subject yet. ${actionHint} to create one for ${examLabel}.`;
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

function latestQuestionMatchesPrior(latestQuestion, priorQuestion) {
  const priorId = priorQuestion.id ?? priorQuestion.question_id;
  if (priorId && String(latestQuestion.id) === String(priorId)) return true;
  if (
    priorId
    && latestQuestion.matched_prior_question_id
    && String(latestQuestion.matched_prior_question_id) === String(priorId)
  ) {
    return true;
  }
  if (
    latestQuestion.topic_id
    && priorQuestion.topic_id
    && String(latestQuestion.topic_id) === String(priorQuestion.topic_id)
  ) {
    return true;
  }
  if (
    latestQuestion.topic_name
    && priorQuestion.topic_name
    && latestQuestion.topic_name === priorQuestion.topic_name
  ) {
    return true;
  }
  return false;
}

export function computeStudyCoverageBands(analysis) {
  const latestQuestions = latestExamQuestions(analysis);
  const pool20 = getStudyPoolByRepeatRank(analysis, 20);
  const pool30 = getStudyPoolByRepeatRank(analysis, 30);
  const pool40 = getStudyPoolByRepeatRank(analysis, 40);

  const bands = {
    20: { questions: 0, marks: 0 },
    30: { questions: 0, marks: 0 },
    40: { questions: 0, marks: 0 },
  };

  for (const question of latestQuestions) {
    const marks = Number(question.marks ?? 0);
    if (latestQuestionMatchesPool(question, pool20)) {
      bands[20].questions += 1;
      bands[20].marks += marks;
    } else if (latestQuestionMatchesPool(question, pool30)) {
      bands[30].questions += 1;
      bands[30].marks += marks;
    } else if (latestQuestionMatchesPool(question, pool40)) {
      bands[40].questions += 1;
      bands[40].marks += marks;
    }
  }

  return bands;
}

function getStudyTierFromRepeatRank(repeatRank) {
  if (repeatRank == null || repeatRank > 40) return null;
  if (repeatRank <= 20) return 20;
  if (repeatRank <= 30) return 30;
  return 40;
}

function getRepeatRankForQuestion(analysis, questionId) {
  const ranked = analysis?.ranked_prior_questions ?? [];
  const row = ranked.find(
    (item) => String(item.id) === String(questionId) || String(item.question_id) === String(questionId),
  );
  return row?.repeat_rank ?? null;
}

function getBestRepeatRankForLatestQuestion(analysis, latestQuestion) {
  const ranked = analysis?.ranked_prior_questions ?? [];
  let bestRank = null;

  for (const priorQuestion of ranked) {
    if (!latestQuestionMatchesPrior(latestQuestion, priorQuestion)) continue;
    const rank = Number(priorQuestion.repeat_rank);
    if (!Number.isFinite(rank)) continue;
    if (bestRank == null || rank < bestRank) bestRank = rank;
  }

  return bestRank;
}

/** Latest-exam rows that matched a prior repeat (stats / AI direct match). */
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
      const repeatRank =
        getBestRepeatRankForLatestQuestion(analysis, question)
        ?? getRepeatRankForQuestion(analysis, priorId)
        ?? getRepeatRankForQuestion(analysis, question.id);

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

/** Repeat hits on the latest paper that are outside the top-40 study shortlist. */
export function getRepeatHitsOutsideTop40(analysis, hitQuestions = getLatestExamRepeatHits(analysis)) {
  const pool40 = getStudyPoolByRepeatRank(analysis, 40);
  const latestById = new Map(
    (analysis?.latest_exam_questions ?? []).map((row) => [String(row.id), row]),
  );

  return hitQuestions.filter((hit) => {
    const latestRow = latestById.get(String(hit.id));
    if (!latestRow) return true;
    return !latestQuestionMatchesPool(latestRow, pool40);
  });
}

export const PAPER_STUDY_BANDS = {
  TOP_20: "20",
  TOP_30: "30",
  TOP_40: "40",
  OUTSIDE: "outside",
  OTHER: "other",
  NOT_IN_DB: "not_in_db",
};

export const PAPER_STUDY_FILTER_OPTIONS = [
  { value: "all", label: "All questions" },
  { value: PAPER_STUDY_BANDS.TOP_20, label: "Top 20" },
  { value: PAPER_STUDY_BANDS.TOP_30, label: "Top 30 add-on" },
  { value: PAPER_STUDY_BANDS.TOP_40, label: "Top 40 add-on" },
  { value: "rest", label: "Rest" },
  { value: PAPER_STUDY_BANDS.NOT_IN_DB, label: "Not in database" },
];

function buildLatestQuestionView(analysis, questionId, appearanceMeta = {}) {
  const latestRow = (analysis?.latest_exam_questions ?? []).find(
    (row) => String(row.id) === String(questionId),
  );

  return (
    latestRow ?? {
      id: questionId,
      topic_id: appearanceMeta.topic_id ?? null,
      topic_name: appearanceMeta.topic_name ?? null,
      was_predicted: false,
      ai_prepared: false,
    }
  );
}

/** Disjoint study band for a latest-paper row (matches coverage tiles). */
export function classifyLatestPaperQuestion(analysis, questionId, appearanceMeta = {}, hitById = null) {
  const question = buildLatestQuestionView(analysis, questionId, appearanceMeta);
  const pool20 = getStudyPoolByRepeatRank(analysis, 20);
  const pool30 = getStudyPoolByRepeatRank(analysis, 30);
  const pool40 = getStudyPoolByRepeatRank(analysis, 40);

  if (latestQuestionMatchesPool(question, pool20)) return PAPER_STUDY_BANDS.TOP_20;
  if (latestQuestionMatchesPool(question, pool30)) return PAPER_STUDY_BANDS.TOP_30;
  if (latestQuestionMatchesPool(question, pool40)) return PAPER_STUDY_BANDS.TOP_40;

  const isRepeat =
    Boolean(question.was_predicted || question.ai_prepared)
    || (hitById && hitById.has(String(questionId)));

  if (isRepeat) return PAPER_STUDY_BANDS.OUTSIDE;
  return PAPER_STUDY_BANDS.OTHER;
}

export function paperQuestionMatchesFilter(band, filter) {
  if (!filter || filter === "all") return true;
  if (filter === PAPER_STUDY_BANDS.NOT_IN_DB) return false;
  if (filter === "rest") return band === PAPER_STUDY_BANDS.OUTSIDE || band === PAPER_STUDY_BANDS.OTHER;
  return band === filter;
}

export function getPaperStudyBandLabel(band) {
  if (band === PAPER_STUDY_BANDS.TOP_20) return "Top 20";
  if (band === PAPER_STUDY_BANDS.TOP_30) return "Top 30 add-on";
  if (band === PAPER_STUDY_BANDS.TOP_40) return "Top 40 add-on";
  if (band === PAPER_STUDY_BANDS.OUTSIDE) return "Below top 40";
  if (band === PAPER_STUDY_BANDS.OTHER) return "Tracked, no repeat";
  if (band === PAPER_STUDY_BANDS.NOT_IN_DB) return "Not in database";
  return "";
}

/** Expected question slots on the printed paper (e.g. 200 for a full VTU paper). */
export function resolveExpectedLatestPaperQuestionCount(analysis, latestPaperMeta = null) {
  const fromPaper = Number(latestPaperMeta?.total_questions ?? 0);
  if (Number.isFinite(fromPaper) && fromPaper > 0) return fromPaper;

  const trackedCount = (analysis?.latest_exam_questions ?? []).length;
  const fromExam = Number(analysis?.latest_exam?.question_count ?? 0);
  return Math.max(fromExam, trackedCount);
}

/** Disjoint buckets that sum to the expected paper question count. */
export function computeLatestPaperQuestionPartition(analysis, latestPaperMeta = null) {
  const expectedTotal = resolveExpectedLatestPaperQuestionCount(analysis, latestPaperMeta);
  const bands = computeStudyCoverageBands(analysis);
  const hitQuestions = getLatestExamRepeatHits(analysis);
  const hitById = new Map(hitQuestions.map((row) => [String(row.id), row]));
  const outsideHits = getRepeatHitsOutsideTop40(analysis, hitQuestions);
  const latestQuestions = analysis?.latest_exam_questions ?? [];
  const trackedCount = latestQuestions.length;

  let otherTracked = 0;
  let otherMarks = 0;

  for (const question of latestQuestions) {
    const band = classifyLatestPaperQuestion(analysis, question.id, {}, hitById);
    if (band !== PAPER_STUDY_BANDS.OTHER) continue;
    otherTracked += 1;
    otherMarks += Number(question.marks ?? 0);
  }

  const trackedMarks = latestQuestions.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const totalMarks = resolveExamMaxMarks(
    analysis?.study_depth_report?.total_marks ?? analysis?.latest_exam?.total_marks ?? 0,
  );
  const notInDatabase = Math.max(0, expectedTotal - trackedCount);
  const notInDatabaseMarks = Math.max(0, totalMarks - trackedMarks);

  const partitionQuestions =
    bands[20].questions
    + bands[30].questions
    + bands[40].questions
    + outsideHits.length
    + otherTracked
    + notInDatabase;

  return {
    expectedTotal,
    trackedCount,
    trackedMarks,
    totalMarks,
    bands,
    hitQuestions,
    outsideHits,
    otherTracked,
    otherMarks,
    notInDatabase,
    notInDatabaseMarks,
    partitionQuestions,
  };
}

function buildTilePreviewItem(question, hitMeta = null, questionMetaById = null) {
  const priorCount = hitMeta?.prior_appearance_count ?? question.matched_prior_appearance_count;
  let meta = null;

  if (priorCount != null && Number(priorCount) > 0) {
    meta = `${priorCount}× before`;
  }

  const paperMeta = questionMetaById?.get?.(String(question.id));
  const questionNumber =
    paperMeta?.questionNumber
    ?? question.question_number
    ?? null;

  return {
    id: String(question.id),
    questionNumber: questionNumber ? String(questionNumber) : null,
    sortOrder: paperMeta?.sortOrder ?? null,
    label: formatQuestionPreview(question, 96),
    marks: Number(question.marks ?? 0) || null,
    topic_name: question.topic_name ?? null,
    meta,
  };
}

function sortTilePreviewItems(items = []) {
  return sortItemsByQuestionNumber(items, (item) => item.questionNumber);
}

/** Scrollable question rows for each latest-paper stat tile (hover preview). */
export function buildLatestPaperTileQuestionLists(
  analysis,
  latestPaperMeta = null,
  questionMetaById = null,
) {
  const partition = computeLatestPaperQuestionPartition(analysis, latestPaperMeta);
  const hitQuestions = partition.hitQuestions;
  const hitById = new Map(hitQuestions.map((row) => [String(row.id), row]));
  const latestQuestions = analysis?.latest_exam_questions ?? [];
  const latestById = new Map(latestQuestions.map((row) => [String(row.id), row]));

  const lists = {
    all: [],
    20: [],
    30: [],
    40: [],
    outside: [],
    other: [],
    not_in_db: [],
  };

  for (const hit of hitQuestions) {
    const question = latestById.get(String(hit.id)) ?? hit;
    lists.all.push(buildTilePreviewItem(question, hit, questionMetaById));
  }

  for (const question of latestQuestions) {
    const band = classifyLatestPaperQuestion(analysis, question.id, {}, hitById);
    const item = buildTilePreviewItem(question, hitById.get(String(question.id)), questionMetaById);

    if (band === PAPER_STUDY_BANDS.TOP_20) lists[20].push(item);
    else if (band === PAPER_STUDY_BANDS.TOP_30) lists[30].push(item);
    else if (band === PAPER_STUDY_BANDS.TOP_40) lists[40].push(item);
    else if (band === PAPER_STUDY_BANDS.OUTSIDE) lists.outside.push(item);
    else if (band === PAPER_STUDY_BANDS.OTHER) lists.other.push(item);
  }

  for (let index = 0; index < partition.notInDatabase; index += 1) {
    lists.not_in_db.push({
      id: `missing-${index + 1}`,
      questionNumber: String(partition.trackedCount + index + 1),
      sortOrder: partition.trackedCount + index,
      label: `Paper slot ${partition.trackedCount + index + 1} — not digitized yet`,
      marks: null,
      topic_name: null,
      meta: "Missing from database",
      synthetic: true,
    });
  }

  for (const key of Object.keys(lists)) {
    lists[key] = sortTilePreviewItems(lists[key]);
  }

  return lists;
}

export function aiPreparedQuestionsOnLatest(latestExamQuestions = []) {
  return latestExamQuestions.filter((question) => question.ai_prepared || question.was_predicted);
}
