import { formatPaperLabel } from "./examVariant";
import { sortItemsByQuestionNumber } from "./paperQuestions";
import { formatQuestionPreview } from "./questionContent";

function formatLatestPaperLabel(latestPaper) {
  if (!latestPaper) return "the latest exam";
  return formatPaperLabel(latestPaper);
}

export function isPredictionAiGenerating(analysis) {
  return analysis?.ai_status === "generating";
}

export function isPredictionAiReady(analysis) {
  return analysis?.ai_status === "ready" && Boolean(analysis?.ai_summary);
}

/** Must-prepare / proof blocks only after a saved prediction analysis report exists. */
export function isMustPrepareReportReady(analysis) {
  return isPredictionAiReady(analysis);
}

function isPredictionAiFailed(analysis) {
  return analysis?.ai_status === "failed";
}

/** At least required_prior_papers completed exams before the latest sitting (admin default: 4 prior → 5 total). */
function meetsPredictionPaperThreshold(analysis) {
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

export function buildPredictionReportReadyToast(analysis) {
  const examLabel = getPredictionCurrentExamLabel(analysis);
  return `Previous paper prediction is ready for ${examLabel}. Your predicted-questions shortlist is updated too.`;
}

export function buildPredictionReportFailedToast(analysis, errorMessage) {
  const examLabel = getPredictionCurrentExamLabel(analysis);
  const detail = sanitizePredictionReportErrorDetail(errorMessage);
  if (detail) {
    return `Couldn't generate previous-paper predictions for ${examLabel}. ${detail}`;
  }
  return `Previous paper prediction could not finish for ${examLabel}. Try generating again.`;
}

function sanitizePredictionReportErrorDetail(errorMessage) {
  if (isTransientPredictionReportError(errorMessage)) return "";
  return String(errorMessage ?? "").trim();
}

export function isTransientPredictionReportError(errorMessage) {
  const detail = String(errorMessage ?? "").trim();
  if (!detail) return false;

  const lower = detail.toLowerCase();
  return (
    lower.includes("failed to fetch")
    || lower.includes("networkerror")
    || lower.includes("network request failed")
    || lower.includes("failed to send a request to the edge function")
    || lower.includes("query rejected")
    || lower.includes("query failed")
    || lower.includes("non-2xx")
    || lower.includes("aborted")
    || lower.includes("aborterror")
    || lower.includes("timeout")
    || lower.includes("timed out")
    || lower.includes("503")
    || lower.includes("504")
    || lower.includes("546")
    || lower.includes("functionshttperror")
    || lower.includes("functionsfetcherror")
    || lower.includes("load failed")
    || lower.includes("gateway")
    || lower.includes("econnreset")
    || lower.includes("socket hang up")
  );
}

export function isDefinitivePredictionGenerateRejection(errorMessage) {
  const lower = String(errorMessage ?? "").trim().toLowerCase();
  if (!lower) return false;

  return (
    lower.includes("not enough past papers")
    || lower.includes("subjectid is required")
    || lower.includes("only admins can force-regenerate")
    || lower.includes("sign in required")
    || lower.includes("gemini_api_key")
    || lower.includes("missing supabase env")
  );
}

export function extractPredictionReportErrorMessage(error) {
  if (!error) return "Could not generate AI report.";
  if (typeof error === "string") return error;
  return (
    error?.data?.error
    || error?.data?.message
    || error?.message
    || error?.error
    || "Could not generate AI report."
  );
}

/** CTA label for opening the latest-paper question breakdown modal. */
export function buildLatestPaperQuestionsLabel(examLabel) {
  const label = String(examLabel ?? "").trim();
  if (!label || label === "the latest exam") return "Questions on latest paper";
  return `Questions on ${label}`;
}

/** Student CTA: open predicted questions that appeared on a previous paper. */
export function buildPredictionComparedResultsLabel(examLabel) {
  const label = String(examLabel ?? "").trim();
  if (!label || label === "the latest exam") return "Predicted questions that appeared";
  return `Predicted questions appeared on ${label}`;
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

/** VTU papers print 100 or 200 max; summing every sub-part over-counts optional/alternate rows. */
const STANDARD_EXAM_MAX_MARKS = [100, 200];
const EXAM_MAX_SNAP_TOLERANCE = 15;

export function resolveExamMaxMarks(rawTotal) {
  const total = Number(rawTotal);
  if (!Number.isFinite(total) || total <= 0) return 0;
  const snap = STANDARD_EXAM_MAX_MARKS.find((max) => Math.abs(total - max) <= EXAM_MAX_SNAP_TOLERANCE);
  return snap ?? total;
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

function getRankedPriorQuestions(analysis) {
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

export function getMustPrepareShortlistPool(analysis, limit = 40) {
  return getStudyPoolByRepeatRank(analysis, limit);
}

function isShortlistPreparedHit(hit, latestRow, poolIds) {
  if (poolIds.has(String(hit.id))) return true;

  const matchedPriorId = String(
    hit.matched_prior_question_id
    ?? latestRow?.ai_matched_prior_question_id
    ?? latestRow?.matched_prior_question_id
    ?? "",
  );

  return matchedPriorId !== "" && poolIds.has(matchedPriorId);
}

/** Prepared repeat matches on the latest paper linked to the top-N study shortlist pool. */
export function getShortlistHitsOnLatest(analysis, shortlistSize = 40) {
  const pool = getStudyPoolByRepeatRank(analysis, shortlistSize);
  const poolIds = new Set(pool.map((row) => String(row.id)));
  const latestById = new Map(
    (analysis?.latest_exam_questions ?? []).map((row) => [String(row.id), row]),
  );

  return getLatestExamRepeatHits(analysis).filter((hit) =>
    isShortlistPreparedHit(hit, latestById.get(String(hit.id)), poolIds),
  );
}

export function getShortlistHitIdSet(analysis, shortlistSize = 40) {
  return new Set(getShortlistHitsOnLatest(analysis, shortlistSize).map((hit) => String(hit.id)));
}

function sumTilePreviewMarks(items = []) {
  return items.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
}

export function buildEligibilityMessage(analysis) {
  if (!analysis || analysis.eligible) return null;

  const required = analysis.required_prior_papers ?? 4;
  const prior = analysis.prior_paper_count ?? 0;

  if (analysis.reason === "no_latest_paper") {
    return "No completed exam papers are available for this subject yet.";
  }

  return `Prediction analysis needs at least ${required} past papers before the selected exam. This subject currently has ${prior}. Upload or process more papers to unlock this view.`;
}

export function buildPredictionGenerateDisabledMessage(analysis) {
  if (!analysis || canGeneratePredictionReport(analysis)) return null;
  return (
    buildEligibilityMessage(analysis) ??
    "Generate unlocks once this subject has enough completed past papers."
  );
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
  { generateError } = {},
) {
  if (!analysis || isPredictionAiReady(analysis)) return null;
  if (!analysis.eligible) return null;

  const examLabel = getPredictionCurrentExamLabel(analysis);
  const actionHint = "Tap Generate predictions below";

  if (generateError) {
    return `Report generation failed. ${actionHint} to try again for ${examLabel}.`;
  }

  if (isPredictionAiFailed(analysis)) {
    return `The last report run did not finish successfully. ${actionHint} to run it again for ${examLabel}.`;
  }

  return `No prediction report has been generated for this subject yet. ${actionHint} to create one for ${examLabel}.`;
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
      const matchedPriorId =
        question.ai_matched_prior_question_id
        ?? question.matched_prior_question_id
        ?? null;
      const prior = matchedPriorId ? priorById.get(String(matchedPriorId)) : null;
      const repeatRank =
        (matchedPriorId != null ? getRepeatRankForQuestion(analysis, matchedPriorId) : null)
        ?? getBestRepeatRankForLatestQuestion(analysis, question);

      return {
        id: question.id,
        marks: question.marks,
        topic_name: question.topic_name,
        matched_prior_question_id: matchedPriorId,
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

/**
 * Three canonical, non-overlapping bands used everywhere the full latest
 * paper is broken down (panel tiles + "View full paper" modal filters):
 *  - TOP_40: tracked question whose repeat is linked (by id or
 *    matched_prior_question_id) to the top-40 study shortlist. This is the
 *    SAME rule as `getShortlistHitsOnLatest` / "Shortlist proof", so this
 *    band always agrees with the Confidence Note proof numbers.
 *  - REMAINING: every other tracked question on the paper (repeat or not).
 *  - NOT_IN_DB: paper slots we don't have digitized at all (synthetic rows,
 *    never matched against a real question).
 */
export const PAPER_STUDY_BANDS = {
  TOP_40: "top40",
  REMAINING: "remaining",
  NOT_IN_DB: "not_in_db",
};

/**
 * Single relatable name for the top-40 study shortlist, reused everywhere it
 * appears to a student: the paper modal filter/band, the Latest Paper Panel
 * tile (Previous Paper Prediction), and Upcoming Paper Prediction —
 * so the same list is never called three different things.
 */
export const MUST_PREPARE_QUESTIONS_LABEL = "Predicted questions";
export const NOT_PREDICTED_QUESTIONS_LABEL = "Not predicted";

export const PAPER_STUDY_FILTER_OPTIONS = [
  { value: PAPER_STUDY_BANDS.TOP_40, label: MUST_PREPARE_QUESTIONS_LABEL },
  { value: PAPER_STUDY_BANDS.REMAINING, label: NOT_PREDICTED_QUESTIONS_LABEL },
  { value: PAPER_STUDY_BANDS.NOT_IN_DB, label: "Not in our database" },
];

export function paperQuestionMatchesFilter(band, filter) {
  if (!filter || filter === "all") return true;
  if (filter === PAPER_STUDY_BANDS.NOT_IN_DB) return false;
  return band === filter;
}

export function getPaperStudyBandLabel(band) {
  if (band === PAPER_STUDY_BANDS.TOP_40) return "Predicted";
  if (band === PAPER_STUDY_BANDS.REMAINING) return NOT_PREDICTED_QUESTIONS_LABEL;
  if (band === PAPER_STUDY_BANDS.NOT_IN_DB) return "Not in our database";
  return "";
}

/** Modal row for any latest-exam-question id — uses paper display when available, else latest-exam data. */
export function buildModalItemFromLatestExamQuestion(
  questionId,
  analysis,
  questionMetaById = null,
  { hit = null, band = null } = {},
) {
  const latestRow = (analysis?.latest_exam_questions ?? []).find(
    (row) => String(row.id) === String(questionId),
  );
  const paperMeta = questionMetaById?.get?.(String(questionId));
  const questionNumber = paperMeta?.questionNumber ?? latestRow?.question_number ?? null;

  return {
    appearance: {
      id: questionId,
      question_number: questionNumber,
      question_text: latestRow?.question_text ?? latestRow?.content ?? null,
      content: latestRow?.content ?? null,
      question: {
        id: questionId,
        marks: hit?.marks ?? latestRow?.marks ?? 0,
        question_text: latestRow?.question_text ?? latestRow?.content ?? null,
        topic: latestRow?.topic_name ? { name: latestRow.topic_name } : null,
      },
    },
    questionId: String(questionId),
    band,
    hit,
    isRepeat: Boolean(hit),
    isShortlistHit: band === PAPER_STUDY_BANDS.TOP_40,
    rank: questionNumber,
    groupLabel: null,
    subLabel: null,
    sortOrder: paperMeta?.sortOrder ?? null,
  };
}

/** Expected question slots on the printed paper (e.g. 200 for a full VTU paper). */
function resolveExpectedLatestPaperQuestionCount(analysis, latestPaperMeta = null) {
  const fromPaper = Number(latestPaperMeta?.total_questions ?? 0);
  if (Number.isFinite(fromPaper) && fromPaper > 0) return fromPaper;

  const trackedCount = (analysis?.latest_exam_questions ?? []).length;
  const fromExam = Number(analysis?.latest_exam?.question_count ?? 0);
  return Math.max(fromExam, trackedCount);
}

/**
 * Ground-truth paper total. When every printed slot is digitized
 * (`notInDatabase` would be 0), the real max marks IS the sum of tracked
 * question marks — trusting the declared/snapped exam total instead would
 * invent marks that belong to no tile (a "not in our system" bucket with 0
 * questions but >0 marks, which then gets hidden from the UI entirely).
 * The declared total is only used as a fallback while slots are still
 * missing, to size the "not in our system" gap.
 */
export function resolveLatestPaperTotalMarks(analysis, latestPaperMeta = null) {
  const expectedTotal = resolveExpectedLatestPaperQuestionCount(analysis, latestPaperMeta);
  const latestQuestions = analysis?.latest_exam_questions ?? [];
  const trackedCount = latestQuestions.length;
  const trackedMarks = latestQuestions.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);

  if (expectedTotal <= trackedCount) {
    // Optional/alternate sub-parts can push the raw sum slightly above 100/200.
    return resolveExamMaxMarks(trackedMarks);
  }

  const declaredTotalMarks = resolveExamMaxMarks(
    analysis?.study_depth_report?.total_marks ?? analysis?.latest_exam?.total_marks ?? 0,
  );
  return resolveExamMaxMarks(Math.max(declaredTotalMarks, trackedMarks));
}

/** Disjoint buckets that sum to the expected paper question count. */
export function computeLatestPaperQuestionPartition(analysis, latestPaperMeta = null) {
  const expectedTotal = resolveExpectedLatestPaperQuestionCount(analysis, latestPaperMeta);
  const hitQuestions = getLatestExamRepeatHits(analysis);
  const latestQuestions = analysis?.latest_exam_questions ?? [];
  const trackedCount = latestQuestions.length;

  const trackedMarks = latestQuestions.reduce((sum, row) => sum + Number(row.marks ?? 0), 0);
  const totalMarks = resolveLatestPaperTotalMarks(analysis, latestPaperMeta);
  const notInDatabase = Math.max(0, expectedTotal - trackedCount);
  const notInDatabaseMarks = Math.max(0, totalMarks - trackedMarks);

  return {
    expectedTotal,
    trackedCount,
    trackedMarks,
    totalMarks,
    hitQuestions,
    notInDatabase,
    notInDatabaseMarks,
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
function buildLatestPaperTileQuestionLists(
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
    top40: [],
    remaining: [],
    not_in_db: [],
  };

  for (const hit of hitQuestions) {
    const question = latestById.get(String(hit.id)) ?? hit;
    lists.all.push(buildTilePreviewItem(question, hit, questionMetaById));
  }

  // "Top 40" is the SAME pool + matching rule as Shortlist proof
  // (matched_prior_question_id / id against ranks 1..40) so this tile always
  // agrees with the Shortlist proof numbers shown above it and with the
  // "Top 40" filter in the full-paper modal — a single source of truth for
  // "top 40" everywhere it appears in the UI.
  const shortlistPool = getStudyPoolByRepeatRank(analysis, 40);
  const shortlistPoolIds = new Set(shortlistPool.map((row) => String(row.id)));
  const shortlistHitIds = new Set();
  for (const hit of hitQuestions) {
    const latestRow = latestById.get(String(hit.id));
    if (!isShortlistPreparedHit(hit, latestRow, shortlistPoolIds)) continue;
    const question = latestRow ?? hit;
    lists.top40.push(buildTilePreviewItem(question, hit, questionMetaById));
    shortlistHitIds.add(String(hit.id));
  }

  for (const question of latestQuestions) {
    if (shortlistHitIds.has(String(question.id))) continue;
    lists.remaining.push(
      buildTilePreviewItem(question, hitById.get(String(question.id)), questionMetaById),
    );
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

/** Tile counts/marks derived from the same preview lists — repeat buckets partition All hits. */
export function buildLatestPaperTileStats(
  analysis,
  latestPaperMeta = null,
  questionMetaById = null,
) {
  const partition = computeLatestPaperQuestionPartition(analysis, latestPaperMeta);
  const lists = buildLatestPaperTileQuestionLists(analysis, latestPaperMeta, questionMetaById);

  const allRepeats = lists.all;
  const top40Study = lists.top40;
  const remaining = lists.remaining;
  const top40Marks = sumTilePreviewMarks(top40Study);
  const remainingMarks = sumTilePreviewMarks(remaining);
  const trackedMarks = top40Marks + remainingMarks;

  const stats = {
    lists,
    partition,
    paperTotalMarks: partition.totalMarks,
    trackedMarks,
    allRepeats: {
      count: allRepeats.length,
      marks: sumTilePreviewMarks(allRepeats),
    },
    top40Study: {
      count: top40Study.length,
      marks: top40Marks,
    },
    remaining: {
      count: remaining.length,
      marks: remainingMarks,
    },
    notInDatabase: {
      count: partition.notInDatabase,
      marks: partition.notInDatabaseMarks,
    },
  };

  stats.validation = validateLatestPaperTileStats(stats);
  return stats;
}

/** Sanity checks so tile marks partition the paper total and repeats do not double-count. */
function validateLatestPaperTileStats(stats) {
  const {
    paperTotalMarks = 0,
    trackedMarks = 0,
    allRepeats = { count: 0, marks: 0 },
    top40Study = { count: 0, marks: 0 },
    remaining = { count: 0, marks: 0 },
    notInDatabase = { count: 0, marks: 0 },
    partition = null,
  } = stats ?? {};

  const checks = [
    {
      id: "tracked_marks_sum",
      ok: top40Study.marks + remaining.marks === trackedMarks,
      message: `Predicted (${top40Study.marks}) + Not predicted (${remaining.marks}) = ${trackedMarks} tracked marks`,
    },
    {
      id: "paper_marks_sum",
      ok: trackedMarks + notInDatabase.marks === paperTotalMarks,
      message: `Tracked (${trackedMarks}) + not in system (${notInDatabase.marks}) = ${paperTotalMarks} paper marks`,
    },
    {
      id: "tracked_questions_sum",
      ok:
        !partition
        || top40Study.count + remaining.count === partition.trackedCount,
      message: `Predicted (${top40Study.count}) + Not predicted (${remaining.count}) = ${partition?.trackedCount ?? "—"} tracked questions`,
    },
    {
      id: "repeats_within_paper",
      ok: allRepeats.marks <= paperTotalMarks,
      message: `All repeat marks (${allRepeats.marks}) fit within paper total (${paperTotalMarks})`,
    },
  ];

  return {
    valid: checks.every((check) => check.ok),
    checks,
  };
}
