import { formatQuestionPreview } from "./questionContent";

function capitalize(value) {
  if (!value) return "";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function truncate(text, max = 120) {
  if (!text) return "";
  const clean = String(text).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

const STOP_WORDS = new Set([
  "about", "after", "also", "been", "before", "being", "both", "each",
  "find", "from", "give", "have", "into", "just", "more", "most", "only",
  "other", "same", "some", "such", "than", "that", "their", "them", "then",
  "there", "these", "they", "this", "those", "through", "using", "what",
  "when", "where", "which", "while", "with", "would", "your",
]);

const TYPE_STUDY_HINTS = {
  theory: "Mostly theory — read, memorize definitions, and practise short written answers.",
  numerical: "Mostly numerical — drill problems and watch calculation patterns.",
  derivation: "Mostly derivations — work through steps on paper until you can reproduce them.",
  program: "Mostly programming — code by hand and trace outputs on paper.",
  diagram: "Mostly diagrams — practise drawing and labelling from memory.",
  mixed: "Mixed style — combine reading with worked examples.",
  unknown: "Mixed style — combine reading with worked examples.",
};

function normalizeAskText(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantTokens(text) {
  return normalizeAskText(text)
    .split(" ")
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
}

function askSimilarity(textA, textB) {
  const normA = normalizeAskText(textA);
  const normB = normalizeAskText(textB);
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  if (normA.length >= 24 && normB.length >= 24) {
    if (normA.includes(normB) || normB.includes(normA)) return 0.78;
  }

  const tokensA = significantTokens(textA);
  const tokensB = significantTokens(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function extractSubPartsFromQuestion(question) {
  const content = question?.content;
  if (!content || typeof content !== "object") return [];

  const subParts = Array.isArray(content.sub_parts) ? content.sub_parts : [];
  return subParts
    .map((part) => ({
      label: part?.label ? String(part.label) : "",
      text: part?.text ? String(part.text).trim() : "",
      marks: part?.marks != null ? Number(part.marks) : null,
    }))
    .filter((part) => part.text.length >= 12);
}

function questionValueScore(question) {
  const marks = Number(question.marks) || 0;
  const occurrence = Number(question.occurrence_count) || 0;
  return occurrence * marks + marks * 0.25 + (Number(question.ai_importance_score) || 0) * 0.05;
}

function normalizeDifficulty(value) {
  const clean = String(value ?? "").trim().toLowerCase();
  if (!clean) return "unknown";
  if (clean.startsWith("easy")) return "easy";
  if (clean.startsWith("hard") || clean.startsWith("difficult")) return "hard";
  if (clean.startsWith("medium") || clean.startsWith("moderate")) return "medium";
  return clean;
}

function studyHintForTopic(types) {
  const entries = Object.entries(types).filter(([type]) => type !== "unknown");
  if (entries.length === 0) return TYPE_STUDY_HINTS.unknown;

  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  const sorted = entries.sort((a, b) => b[1] - a[1]);
  const [dominantType, dominantCount] = sorted[0];
  const share = total > 0 ? dominantCount / total : 0;

  if (share >= 0.55 && TYPE_STUDY_HINTS[dominantType]) {
    return TYPE_STUDY_HINTS[dominantType].replace(/^Mostly /, `${Math.round(share * 100)}% ${dominantType} — `);
  }
  return TYPE_STUDY_HINTS.mixed;
}

/**
 * Cumulative "cover the exam with less" curve — top-N questions vs marks covered.
 */
export function buildCoverageSimulator(questions = []) {
  if (!questions.length) {
    return {
      totalMarks: 0,
      totalQuestions: 0,
      milestones: [],
      hourBudgets: [],
      curve: [],
      headline: "",
    };
  }

  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
  const ranked = [...questions].sort(
    (a, b) =>
      questionValueScore(b) - questionValueScore(a) ||
      (Number(b.marks) || 0) - (Number(a.marks) || 0),
  );

  let cumulativeMarks = 0;
  const curve = ranked.map((question, index) => {
    cumulativeMarks += Number(question.marks) || 0;
    return {
      questionCount: index + 1,
      marksCovered: cumulativeMarks,
      coveragePct: totalMarks > 0 ? Math.round((cumulativeMarks / totalMarks) * 100) : 0,
    };
  });

  const milestoneCounts = [5, 10, 15, 20, 25, 30, 40].filter((n) => n <= ranked.length);
  const milestones = milestoneCounts.map((count) => {
    const point = curve[count - 1];
    return {
      questionCount: count,
      marksCovered: point.marksCovered,
      coveragePct: point.coveragePct,
      label: `Top ${count} questions cover ${point.coveragePct}% of marks (${point.marksCovered}/${totalMarks}m)`,
    };
  });

  const questionsPerHour = 4;
  const hourBudgets = [2, 3, 5, 8].map((hours) => {
    const count = Math.min(hours * questionsPerHour, ranked.length);
    const point = curve[count - 1];
    return {
      hours,
      questionCount: count,
      marksCovered: point.marksCovered,
      coveragePct: point.coveragePct,
      label: `${hours}h ≈ ${count} questions → ${point.coveragePct}% of marks`,
    };
  });

  const top15 = curve[Math.min(14, curve.length - 1)];
  const headline =
    ranked.length >= 15
      ? `Studying just the top 15 questions covers ${top15.coveragePct}% of historically weighted marks in this set.`
      : `Studying the top ${ranked.length} ranked questions covers ${curve[curve.length - 1].coveragePct}% of marks here.`;

  return {
    totalMarks,
    totalQuestions: questions.length,
    milestones,
    hourBudgets,
    curve,
    headline,
  };
}

/**
 * Topic × question-type cross-tab with study hints per topic.
 */
export function buildTopicTypeCrossTab(questions = []) {
  const topicMap = new Map();

  for (const question of questions) {
    const topic = question.topic_name?.trim() || "General";
    const type = question.question_type || "unknown";
    const entry = topicMap.get(topic) || { name: topic, types: {}, total: 0, totalMarks: 0 };

    entry.types[type] = (entry.types[type] || 0) + 1;
    entry.total += 1;
    entry.totalMarks += Number(question.marks) || 0;
    topicMap.set(topic, entry);
  }

  return [...topicMap.values()]
    .sort((a, b) => b.totalMarks - a.totalMarks || b.total - a.total)
    .map((entry) => {
      const typeRows = Object.entries(entry.types)
        .sort((a, b) => b[1] - a[1])
        .map(([type, count]) => ({
          type,
          label: capitalize(type),
          count,
          share: Math.round((count / entry.total) * 100),
        }));

      const dominant = typeRows[0];
      return {
        name: entry.name,
        total: entry.total,
        totalMarks: entry.totalMarks,
        types: typeRows,
        dominantType: dominant?.label ?? "Mixed",
        dominantShare: dominant?.share ?? 0,
        studyHint: studyHintForTopic(entry.types),
      };
    });
}

/**
 * Difficulty vs marks — where heavy marks actually sit.
 */
export function buildDifficultyMarksReport(questions = []) {
  const buckets = new Map();

  for (const question of questions) {
    const difficulty = normalizeDifficulty(question.difficulty);
    const marks = Number(question.marks) || 0;
    const entry = buckets.get(difficulty) || {
      difficulty,
      label: capitalize(difficulty),
      count: 0,
      totalMarks: 0,
    };
    entry.count += 1;
    entry.totalMarks += marks;
    buckets.set(difficulty, entry);
  }

  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
  const rows = [...buckets.values()]
    .sort((a, b) => b.totalMarks - a.totalMarks)
    .map((entry) => ({
      ...entry,
      avgMarks: Math.round((entry.totalMarks / entry.count) * 10) / 10,
      marksShare: totalMarks > 0 ? Math.round((entry.totalMarks / totalMarks) * 100) : 0,
      barWidth: totalMarks > 0 ? Math.round((entry.totalMarks / totalMarks) * 100) : 0,
    }));

  const hardRow = rows.find((row) => row.difficulty === "hard");
  const easyRow = rows.find((row) => row.difficulty === "easy");
  let insight =
    "Use difficulty together with marks — heavy-mark hard questions usually deserve priority over easy one-mark fillers.";

  if (hardRow && easyRow && hardRow.avgMarks > easyRow.avgMarks + 1) {
    insight = `Hard questions average ${hardRow.avgMarks} marks vs ${easyRow.avgMarks} for easy — spend limited time on hard repeats first.`;
  } else if (hardRow && hardRow.marksShare >= 35) {
    insight = `${hardRow.marksShare}% of marks sit in hard questions — prioritise those over low-mark easy asks.`;
  }

  return { rows, totalMarks, insight };
}

/**
 * Long-tail list — appeared once, for students ahead of schedule.
 */
export function buildLongTailList(questions = [], limit = 12) {
  return [...questions]
    .filter((q) => (Number(q.occurrence_count) || 0) <= 1)
    .sort(
      (a, b) =>
        (Number(b.marks) || 0) - (Number(a.marks) || 0) ||
        (Number(b.ai_importance_score) || 0) - (Number(a.ai_importance_score) || 0),
    )
    .slice(0, limit)
    .map((q) => ({
      id: q.id,
      topic: q.topic_name || "General",
      marks: Number(q.marks) || 0,
      occurrence: Number(q.occurrence_count) || 0,
      difficulty: q.difficulty ? capitalize(String(q.difficulty)) : null,
      preview: formatQuestionPreview(q, 100),
    }));
}

/**
 * Sub-part-level repeat clusters — same ask across differently-worded compound questions.
 */
export function analyzeSubPartRepeats(questions = [], similarityThreshold = 0.52) {
  const asks = [];

  for (const question of questions) {
    const subParts = extractSubPartsFromQuestion(question);
    if (subParts.length === 0) continue;

    for (const part of subParts) {
      asks.push({
        questionId: question.id,
        topic: question.topic_name || "General",
        parentPreview: formatQuestionPreview(question, 90),
        label: part.label,
        text: part.text,
        preview: truncate(part.text, 110),
        marks: part.marks,
      });
    }
  }

  if (asks.length < 2) {
    return { clusters: [], structuredQuestionCount: asks.length > 0 ? new Set(asks.map((a) => a.questionId)).size : 0 };
  }

  const clusters = [];

  for (const ask of asks) {
    let matchedCluster = null;

    for (const cluster of clusters) {
      if (askSimilarity(ask.text, cluster.representativeText) >= similarityThreshold) {
        matchedCluster = cluster;
        break;
      }
    }

    if (matchedCluster) {
      matchedCluster.asks.push(ask);
      if (ask.text.length > matchedCluster.representativeText.length) {
        matchedCluster.representativeText = ask.text;
        matchedCluster.preview = ask.preview;
      }
    } else {
      clusters.push({
        representativeText: ask.text,
        preview: ask.preview,
        asks: [ask],
      });
    }
  }

  const structuredQuestionCount = new Set(asks.map((ask) => ask.questionId)).size;

  const enriched = clusters
    .filter((cluster) => cluster.asks.length >= 2)
    .map((cluster, index) => {
      const parentIds = [...new Set(cluster.asks.map((ask) => ask.questionId))];
      const parentQuestions = parentIds.map((id) => {
        const sample = cluster.asks.find((ask) => ask.questionId === id);
        return {
          id,
          topic: sample?.topic ?? "General",
          preview: sample?.parentPreview ?? "",
        };
      });

      return {
        id: `cluster-${index + 1}`,
        preview: cluster.preview,
        askCount: cluster.asks.length,
        parentQuestionCount: parentIds.length,
        headline:
          parentIds.length > 1
            ? `This type of ask appeared ${cluster.asks.length}× across ${parentIds.length} differently-worded compound questions`
            : `This sub-ask repeats ${cluster.asks.length}× inside compound questions`,
        parentQuestions,
        labels: [...new Set(cluster.asks.map((ask) => ask.label).filter(Boolean))],
      };
    })
    .sort(
      (a, b) =>
        b.askCount - a.askCount ||
        b.parentQuestionCount - a.parentQuestionCount,
    )
    .slice(0, 8);

  return { clusters: enriched, structuredQuestionCount };
}

/**
 * Bundle all advanced exam-prep analytics for a question set.
 */
export function computeExamPrepAnalytics(questions = []) {
  return {
    coverageSimulator: buildCoverageSimulator(questions),
    topicTypeCrossTab: buildTopicTypeCrossTab(questions),
    difficultyMarks: buildDifficultyMarksReport(questions),
    longTail: buildLongTailList(questions),
    subPartRepeats: analyzeSubPartRepeats(questions),
  };
}
