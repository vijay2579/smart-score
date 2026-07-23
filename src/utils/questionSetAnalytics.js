import { computeExamPrepAnalytics } from "./examPrepAnalytics";
import {
  formatQuestionPreview,
  formatQuestionType,
  isCompoundQuestion,
} from "./questionContent";

function capitalize(value) {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const ONE_DAY_STUDY_MINUTES = 8 * 60;
const TWO_DAY_STUDY_MINUTES = 16 * 60;
const THREE_DAY_STUDY_MINUTES = 24 * 60;

const MINUTES_PER_MARK = {
  high: 14,
  medium: 9,
  low: 4,
};

function buildTimeBudget(highMinutes, mediumMinutes, lowMinutes) {
  const totalMinutes = highMinutes + mediumMinutes + lowMinutes;
  return {
    highMinutes,
    mediumMinutes,
    lowMinutes,
    totalMinutes,
    totalHours: Math.round((totalMinutes / 60) * 10) / 10,
    feasibility: {
      oneDay: totalMinutes <= ONE_DAY_STUDY_MINUTES,
      twoDay: totalMinutes <= TWO_DAY_STUDY_MINUTES,
      threeDay: totalMinutes <= THREE_DAY_STUDY_MINUTES,
    },
    recommendedFocusMinutes: highMinutes + Math.round(mediumMinutes * 0.6),
  };
}

function buildTopicWeightMap(questions) {
  const topicMarks = new Map();
  let totalMarks = 0;

  for (const question of questions) {
    const marks = Number(question.marks) || 0;
    const topic = question.topic_name?.trim() || "General";
    totalMarks += marks;
    topicMarks.set(topic, (topicMarks.get(topic) || 0) + marks);
  }

  const weights = new Map();
  for (const [topic, marks] of topicMarks.entries()) {
    weights.set(topic, totalMarks > 0 ? marks / totalMarks : 0);
  }
  return weights;
}

function scoreQuestion(question, topicWeightByName, maxMarks, maxOccurrence) {
  const marks = Number(question.marks) || 0;
  const occurrence = Number(question.occurrence_count) || 0;
  const topic = question.topic_name?.trim() || "General";
  const topicWeight = topicWeightByName.get(topic) || 0;
  const importance = Number(question.ai_importance_score) || 0;

  const repeatPart = maxOccurrence > 0 ? (occurrence / maxOccurrence) * 35 : occurrence > 1 ? 20 : 0;
  const marksPart = maxMarks > 0 ? (marks / maxMarks) * 25 : 0;
  const topicPart = topicWeight * 30;
  const importancePart = (Math.min(Math.max(importance, 0), 100) / 100) * 10;

  return Math.round((repeatPart + marksPart + topicPart + importancePart) * 10) / 10;
}

function toPriorityItem(question, tier, score, reason) {
  const marks = Number(question.marks) || 0;
  const minutesPerMark = MINUTES_PER_MARK[tier] ?? MINUTES_PER_MARK.medium;

  return {
    id: question.id,
    topic: question.topic_name || "General",
    marks,
    occurrence: Number(question.occurrence_count) || 0,
    preview: formatQuestionPreview(question, 140),
    questionType: question.question_type || null,
    typeLabel: formatQuestionType(question.question_type),
    difficulty: question.difficulty || null,
    isCompound: isCompoundQuestion(question),
    score,
    tier,
    reason,
    studyMinutes: Math.max(Math.round(marks * minutesPerMark), tier === "high" ? 15 : 10),
  };
}

function bucketByScore(scoredItems) {
  const sorted = [...scoredItems].sort((a, b) => b.score - a.score || b.marks - a.marks);
  const count = sorted.length;
  if (count === 0) return { high: [], medium: [], low: [] };

  const highCut = Math.max(Math.ceil(count * 0.28), 1);
  const mediumCut = Math.max(Math.ceil(count * 0.62), highCut + 1);

  const high = [];
  const medium = [];
  const low = [];

  sorted.forEach((item, index) => {
    let tier = "low";
    if (index < highCut || item.score >= 68) tier = "high";
    else if (index < mediumCut || item.score >= 38) tier = "medium";

    const entry = toPriorityItem(
      item.question,
      tier,
      item.score,
      item.reason || defaultPriorityReason(item.question, tier),
    );

    if (tier === "high") high.push(entry);
    else if (tier === "medium") medium.push(entry);
    else low.push(entry);
  });

  return { high, medium, low };
}

function defaultPriorityReason(question, tier) {
  const occurrence = Number(question.occurrence_count) || 0;
  const marks = Number(question.marks) || 0;

  if (tier === "high") {
    if (occurrence > 2) return `Asked ${occurrence}× before — high repeat value for ${marks} marks.`;
    if (marks >= 10) return `Heavy ${marks}-mark question — strong ROI if it appears.`;
    return "Top-weight topic + strong exam signal — do this first.";
  }
  if (tier === "medium") {
    return "Worth practising once you finish must-do repeats and heavy topics.";
  }
  return "Lower exam pressure — skim if time runs out.";
}

/**
 * Rank questions into high / medium / low tiers with estimated study minutes.
 */
function buildQuestionPriorityTiers(questions = []) {
  if (!Array.isArray(questions) || questions.length === 0) {
    return {
      high: [],
      medium: [],
      low: [],
      order: [],
      timeBudget: buildTimeBudget(0, 0, 0),
    };
  }

  const topicWeightByName = buildTopicWeightMap(questions);
  const maxMarks = Math.max(...questions.map((q) => Number(q.marks) || 0), 1);
  const maxOccurrence = Math.max(...questions.map((q) => Number(q.occurrence_count) || 0), 1);

  const scoredItems = questions.map((question) => ({
    question,
    score: scoreQuestion(question, topicWeightByName, maxMarks, maxOccurrence),
    marks: Number(question.marks) || 0,
    reason: null,
  }));

  const { high, medium, low } = bucketByScore(scoredItems);
  const sumMinutes = (items) => items.reduce((sum, item) => sum + item.studyMinutes, 0);

  const highMinutes = sumMinutes(high);
  const mediumMinutes = sumMinutes(medium);
  const lowMinutes = sumMinutes(low);

  const order = [
    ...high.map((item) => item.id),
    ...medium.map((item) => item.id),
    ...low.map((item) => item.id),
  ];

  return {
    high,
    medium,
    low,
    order,
    timeBudget: buildTimeBudget(highMinutes, mediumMinutes, lowMinutes),
  };
}

/**
 * Apply AI tier overrides (questionId → tier + reason) on top of score buckets.
 */
export function mergeAiQuestionPriorities(baseTiers, aiPriorities = []) {
  if (!Array.isArray(aiPriorities) || aiPriorities.length === 0) return baseTiers;

  const byId = new Map();
  for (const tier of ["high", "medium", "low"]) {
    for (const item of baseTiers[tier]) byId.set(item.id, { ...item });
  }

  for (const row of aiPriorities) {
    const id = row?.questionId;
    const tier = row?.tier;
    if (!id || !["high", "medium", "low"].includes(tier)) continue;
    const existing = byId.get(id);
    if (!existing) continue;
    byId.set(id, {
      ...existing,
      tier,
      reason: row.reason || existing.reason,
      studyMinutes: Math.max(
        Math.round((existing.marks || 1) * MINUTES_PER_MARK[tier]),
        tier === "high" ? 15 : 10,
      ),
    });
  }

  const high = [];
  const medium = [];
  const low = [];

  for (const item of byId.values()) {
    if (item.tier === "high") high.push(item);
    else if (item.tier === "medium") medium.push(item);
    else low.push(item);
  }

  const sortTier = (a, b) => b.score - a.score || b.marks - a.marks;
  high.sort(sortTier);
  medium.sort(sortTier);
  low.sort(sortTier);

  const sumMinutes = (items) => items.reduce((sum, item) => sum + item.studyMinutes, 0);
  const highMinutes = sumMinutes(high);
  const mediumMinutes = sumMinutes(medium);
  const lowMinutes = sumMinutes(low);

  return {
    high,
    medium,
    low,
    order: [...high, ...medium, ...low].map((item) => item.id),
    timeBudget: buildTimeBudget(highMinutes, mediumMinutes, lowMinutes),
  };
}

export function formatStudyMinutes(minutes) {
  if (!minutes) return "0m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/**
 * Derive student-facing analytics from a flat list of exam questions.
 * Reusable anywhere a question set is shown (syllabus search, topic drill-down, etc.).
 */
export function computeQuestionSetAnalytics(questions = []) {
  if (!Array.isArray(questions) || questions.length === 0) {
    return {
      totalQuestions: 0,
      totalMarks: 0,
      repeatCount: 0,
      repeatRate: 0,
      uniqueTopics: 0,
      avgMarks: 0,
      marksBreakdown: [],
      typeBreakdown: [],
      topicBreakdown: [],
      topRepeats: [],
      priorityTiers: buildQuestionPriorityTiers([]),
      examPrep: computeExamPrepAnalytics([]),
    };
  }

  const marksMap = new Map();
  const typeMap = new Map();
  const topicMap = new Map();
  let totalMarks = 0;
  let repeatCount = 0;

  for (const question of questions) {
    const marks = Number(question.marks) || 0;
    const occurrence = Number(question.occurrence_count) || 0;
    const type = question.question_type || "unknown";
    const topic = question.topic_name?.trim() || "General";

    totalMarks += marks;
    if (occurrence > 1) repeatCount += 1;

    marksMap.set(marks, (marksMap.get(marks) || 0) + 1);
    typeMap.set(type, (typeMap.get(type) || 0) + 1);

    const topicEntry = topicMap.get(topic) || {
      name: topic,
      count: 0,
      totalMarks: 0,
      repeatCount: 0,
      maxOccurrence: 0,
    };
    topicEntry.count += 1;
    topicEntry.totalMarks += marks;
    if (occurrence > 1) topicEntry.repeatCount += 1;
    topicEntry.maxOccurrence = Math.max(topicEntry.maxOccurrence, occurrence);
    topicMap.set(topic, topicEntry);
  }

  const totalQuestions = questions.length;
  const maxMarksCount = Math.max(...marksMap.values(), 1);

  const marksBreakdown = [...marksMap.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([marks, count]) => ({
      marks,
      label: `${marks} mark${marks === 1 ? "" : "s"}`,
      count,
      share: Math.round((count / totalQuestions) * 100),
      barWidth: Math.round((count / maxMarksCount) * 100),
    }));

  const maxTypeCount = Math.max(...typeMap.values(), 1);
  const typeBreakdown = [...typeMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({
      type,
      label: capitalize(type),
      count,
      share: Math.round((count / totalQuestions) * 100),
      barWidth: Math.round((count / maxTypeCount) * 100),
    }));

  const topicBreakdown = [...topicMap.values()]
    .sort((a, b) => b.totalMarks - a.totalMarks || b.count - a.count)
    .map((entry) => ({
      ...entry,
      share: Math.round((entry.count / totalQuestions) * 100),
      barWidth: Math.round((entry.totalMarks / Math.max(totalMarks, 1)) * 100),
    }));

  const topRepeats = [...questions]
    .filter((q) => (Number(q.occurrence_count) || 0) > 1)
    .sort(
      (a, b) =>
        (Number(b.occurrence_count) || 0) - (Number(a.occurrence_count) || 0) ||
        (Number(b.marks) || 0) - (Number(a.marks) || 0),
    )
    .slice(0, 5)
    .map((q) => ({
      id: q.id,
      topic: q.topic_name || "General",
      marks: Number(q.marks) || 0,
      occurrence: Number(q.occurrence_count) || 0,
      preview: formatQuestionPreview(q, 100),
    }));

  return {
    totalQuestions,
    totalMarks,
    repeatCount,
    repeatRate: Math.round((repeatCount / totalQuestions) * 100),
    uniqueTopics: topicMap.size,
    avgMarks: Math.round((totalMarks / totalQuestions) * 10) / 10,
    marksBreakdown,
    typeBreakdown,
    topicBreakdown,
    topRepeats,
    priorityTiers: buildQuestionPriorityTiers(questions),
    examPrep: computeExamPrepAnalytics(questions),
  };
}

export function scoreOutlookMeta(outlook) {
  switch (outlook) {
    case "strong":
      return { label: "Strong prep potential", tone: "green" };
    case "needs-work":
      return { label: "Needs focused work", tone: "amber" };
    default:
      return { label: "Moderate coverage", tone: "blue" };
  }
}

export function priorityTierMeta(tier) {
  switch (tier) {
    case "high":
      return { label: "Must do first", tone: "red", hint: "Repeats & heavy marks — non-negotiable when time is tight." };
    case "medium":
      return { label: "Do if time allows", tone: "amber", hint: "Practice after high-priority set is done." };
    default:
      return { label: "Skim / skip last", tone: "slate", hint: "Lowest ROI — only if everything else is covered." };
  }
}
