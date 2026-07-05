import { replaceQuestionIdsInText } from "./questionContent";

const MAX_BULLETS = 6;
const BULLET_MAX = 88;

export function truncateBullet(text, max = BULLET_MAX) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trim()}…`;
}

export function stripQuestionRefs(text) {
  return String(text ?? "")
    .replace(/\s*[(\[]Q\d+(?:\s*,\s*Q\d+)*[)\]]/gi, "")
    .replace(/\s*[–—-]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstClause(text, max = 72) {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  const split = clean.split(/(?<=[.!?])\s+|;\s+|—\s+|–\s+/);
  return truncateBullet(split[0] ?? clean, max);
}

function applyLabels(items, questionLabels) {
  if (!questionLabels) return items;
  return items.map((item) => replaceQuestionIdsInText(item, questionLabels));
}

function clampBullets(items) {
  return items.filter(Boolean).slice(0, MAX_BULLETS);
}

function formatPriorityTopics(topics = []) {
  return clampBullets(
    topics.map((item) => {
      const topic = item.topic?.trim();
      if (!topic) return "";
      const detail = firstClause(item.focus || item.reason, 64);
      return detail ? `${topic}: ${detail}` : topic;
    }),
  );
}

function formatQuickWins(items = []) {
  return clampBullets(
    items.map((raw) => {
      const text = stripQuestionRefs(raw);
      const dash = text.split(/\s*[–—-]\s+/);
      if (dash.length >= 2) {
        return truncateBullet(`${dash[0].trim()} — ${firstClause(dash.slice(1).join(" "), 48)}`);
      }
      return truncateBullet(text);
    }),
  );
}

function formatStudyPlan(steps = []) {
  return clampBullets(
    steps.map((step) => {
      const action = String(step.action ?? "").replace(/^\d+\.\s*/, "").trim();
      const colon = action.indexOf(":");
      if (colon > 0 && colon < 36) {
        const head = action.slice(0, colon).trim();
        const tail = firstClause(action.slice(colon + 1), 52);
        return truncateBullet(`${head}: ${tail}`);
      }
      return truncateBullet(firstClause(action));
    }),
  );
}

function formatExamStrategy(text) {
  if (!text?.trim()) return [];
  return clampBullets(
    text
      .split(/(?<=[.!?])\s+/)
      .map((part) => truncateBullet(stripQuestionRefs(part)))
      .filter((part) => part.length > 8),
  );
}

function formatStringList(items = []) {
  return clampBullets(items.map((item) => truncateBullet(stripQuestionRefs(item))));
}

function formatSubPartRepeats(clusters = []) {
  return clampBullets(
    clusters.map((cluster) => {
      const preview = truncateBullet(cluster.preview, 62);
      if (cluster.parentQuestionCount > 1) {
        return `${cluster.askCount}× across ${cluster.parentQuestionCount} papers — ${preview}`;
      }
      return `${cluster.askCount}× in compounds — ${preview}`;
    }),
  );
}

const TOPIC_STUDY_VERBS = {
  theory: "definitions & short answers",
  numerical: "drill problems & steps",
  derivation: "reproduce derivations on paper",
  program: "hand-write code & trace output",
  diagram: "draw & label from memory",
  mixed: "mix reading with worked examples",
  unknown: "mix reading with worked examples",
};

function formatTopicStudyHints(topics = []) {
  return clampBullets(
    topics.map((topic) => {
      const type = topic.dominantType || "mixed";
      const verb = TOPIC_STUDY_VERBS[type] || TOPIC_STUDY_VERBS.mixed;
      return truncateBullet(`${topic.name} (${topic.dominantShare}% ${type}) — ${verb}`);
    }),
  );
}

function formatDifficultyRows(difficultyMarks) {
  if (!difficultyMarks?.rows?.length) return [];

  const bullets = [];
  if (difficultyMarks.insight) {
    bullets.push(truncateBullet(firstClause(difficultyMarks.insight, 84)));
  }

  for (const row of difficultyMarks.rows) {
    bullets.push(
      truncateBullet(
        `${row.label} — ${row.avgMarks}m avg · ${row.count} Q · ${row.marksShare}% marks`,
      ),
    );
  }

  return clampBullets(bullets);
}

function formatLongTail(items = []) {
  return clampBullets(
    items.map((item) =>
      truncateBullet(`${item.marks}m · ${item.topic} — ${firstClause(item.preview, 48)}`),
    ),
  );
}

function formatTopRepeats(items = []) {
  return clampBullets(
    items.map((item) =>
      truncateBullet(`${item.occurrence}× · ${item.marks}m · ${item.topic} — ${firstClause(item.preview, 40)}`),
    ),
  );
}

/**
 * Build compact guide panels (max 6 bullets each) for the report grid.
 */
export function buildReportGuidePanels({
  aiReport,
  analytics,
  examPrep,
  questionLabels,
}) {
  const panels = [];
  const { subPartRepeats, topicTypeCrossTab, difficultyMarks, longTail } = examPrep ?? {};

  const revise = applyLabels(formatPriorityTopics(aiReport?.priorityTopics), questionLabels);
  if (revise.length) {
    panels.push({ key: "revise", title: "Revise first", items: revise, tone: "topics" });
  }

  const quickWins = applyLabels(formatQuickWins(aiReport?.quickWins), questionLabels);
  if (quickWins.length) {
    panels.push({ key: "quick-wins", title: "Quick wins", items: quickWins, tone: "wins" });
  }

  const studyPlan = applyLabels(formatStudyPlan(aiReport?.studyPlan), questionLabels);
  if (studyPlan.length) {
    panels.push({ key: "study-plan", title: "Study plan", items: studyPlan, tone: "plan" });
  }

  const examStrategy = applyLabels(formatExamStrategy(aiReport?.examDayStrategy), questionLabels);
  if (examStrategy.length) {
    panels.push({ key: "exam-strategy", title: "Exam strategy", items: examStrategy, tone: "strategy" });
  }

  const examTips = applyLabels(formatStringList(aiReport?.examTips), questionLabels);
  if (examTips.length) {
    panels.push({ key: "exam-tips", title: "Exam tips", items: examTips, tone: "tips" });
  }

  const watchOut = applyLabels(
    aiReport?.gaps?.length
      ? formatStringList(aiReport.gaps)
      : formatTopRepeats(analytics?.topRepeats ?? []),
    questionLabels,
  );
  if (watchOut.length) {
    panels.push({
      key: "watch-out",
      title: aiReport?.gaps?.length ? "Watch out for" : "Top repeats",
      items: watchOut,
      tone: "warn",
    });
  }

  const hiddenRepeats = formatSubPartRepeats(subPartRepeats?.clusters ?? []);
  if (hiddenRepeats.length) {
    panels.push({ key: "hidden-repeats", title: "Hidden repeats", items: hiddenRepeats, tone: "repeat" });
  }

  const topicHints = formatTopicStudyHints(topicTypeCrossTab?.slice(0, MAX_BULLETS) ?? []);
  if (topicHints.length) {
    panels.push({ key: "topic-approach", title: "Topic approach", items: topicHints, tone: "topics" });
  }

  const difficulty = formatDifficultyRows(difficultyMarks);
  if (difficulty.length) {
    panels.push({ key: "difficulty", title: "Difficulty split", items: difficulty, tone: "meta" });
  }

  const extra = formatLongTail(longTail ?? []);
  if (extra.length) {
    panels.push({ key: "extra-time", title: "Extra time", items: extra, tone: "meta" });
  }

  return panels;
}
