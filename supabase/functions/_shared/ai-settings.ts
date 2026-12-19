// Shared AI model settings for every Gemini-calling Edge Function.
//
// Admins edit these on Admin > AI models (AdminAiSettingsPage). Values are
// stored in public.ai_model_settings (key -> jsonb), read here with the
// service role and merged over DEFAULTS. Unknown keys, unknown models and
// out-of-range numbers are ignored, so a bad row can never break parsing.
//
// Gemini Helium is deliberately NOT allowed: it showed no cost or quality
// benefit over Hydrogen in staging tests.
// deno-lint-ignore-file no-explicit-any

export type AiModelId =
  | "gemini-4-hydrogen"
  | "gemini-4-neon"
  | "gemini-4-carbon"
  | "gemini-3.5-flash"
  | "gemini-3.5-flash-lite"
  | "gemini-3.1-flash-lite"
  | "gemini-2.5-flash";

export type AiModelInfo = {
  id: AiModelId;
  label: string;
  tier: "cheap" | "standard" | "premium";
  /** USD per 1M input / output tokens (thinking bills as output). */
  inputUsd: number;
  outputUsd: number;
  /** Gemini 4 models accept thinkingLevel low/medium/high/xhigh. */
  thinkingLevels: string[];
  note: string;
};

export const AI_MODELS: AiModelInfo[] = [
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite", tier: "cheap", inputUsd: 0.25, outputUsd: 1.5, thinkingLevels: [],
    note: "Cheapest. Same question coverage on short/calculation papers; may shorten long instructions." },
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", tier: "cheap", inputUsd: 0.3, outputUsd: 2.5, thinkingLevels: [],
    note: "Cheap, newer than 3.1 Flash-Lite." },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash", tier: "standard", inputUsd: 0.75, outputUsd: 3.75, thinkingLevels: [],
    note: "Price rises to Hydrogen's on 31 Dec 2026." },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash", tier: "standard", inputUsd: 0.3, outputUsd: 2.5, thinkingLevels: [],
    note: "Older; used for recitation recovery and reports." },
  { id: "gemini-4-hydrogen", label: "Gemini 4 Hydrogen", tier: "standard", inputUsd: 1.5, outputUsd: 7.5, thinkingLevels: ["low", "medium", "high", "xhigh"],
    note: "Default for paper processing. Keeps exact question wording." },
  { id: "gemini-4-neon", label: "Gemini 4 Neon", tier: "premium", inputUsd: 3, outputUsd: 15, thinkingLevels: ["low", "medium", "high", "xhigh"],
    note: "Stronger Pro tier; fallback when Hydrogen fails or hits a recitation block." },
  { id: "gemini-4-carbon", label: "Gemini 4 Carbon", tier: "premium", inputUsd: 4, outputUsd: 20, thinkingLevels: ["low", "medium", "high", "xhigh"],
    note: "Most capable. Used for comparison and syllabus reports." },
];

export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id) as string[];

export type QuestionExtractionSettings = {
    /** "auto" = the server picks models from measured history; "manual" = use the values below. */
    mode: "auto" | "manual";
    primaryModel: string;
    fallbackModel: string;
    primaryThinkingLevel: string;
    cheapFirstEnabled: boolean;
    cheapModel: string;
    /** Model used to re-extract a paper when the cheap/primary result fails the checks. */
    escalateModel: string;
    escalateOnMissingWholeNumbers: boolean;
    escalateOnMissingSubParts: boolean;
    escalateOnFailedPages: boolean;
    escalateOnShortText: boolean;
    maxShortTextShare: number;
    /** Escalate when typical question is shorter than this fraction of the subject's history. */
    escalateOnShortVsHistory: boolean;
    minWordsRatioVsHistory: number;
    /** Subjects (comma-separated keywords) always extracted with primaryModel. */
    alwaysPrimarySubjects: string;
    helperModel: string;
    recitationRecoveryModel: string;
};
export type ReportSettings = { mode: "auto" | "manual"; model: string; thinkingLevel: string };
export type AiSettings = {
  headerRead: { mode: "auto" | "manual"; model: string };
  questionExtraction: QuestionExtractionSettings;
  questionComparison: ReportSettings;
  syllabusReport: ReportSettings;
  predictionReport: ReportSettings;
  modelQuestionPaper: ReportSettings;
};

export type AiSettingsKey = keyof AiSettings;

export const AI_SETTINGS_DEFAULTS: AiSettings = {
  headerRead: { mode: "auto", model: "gemini-4-hydrogen" },
  questionExtraction: {
    mode: "auto",
    primaryModel: "gemini-4-hydrogen",
    fallbackModel: "gemini-4-neon",
    primaryThinkingLevel: "low",
    cheapFirstEnabled: true,
    cheapModel: "gemini-3.1-flash-lite",
    escalateModel: "gemini-4-hydrogen",
    escalateOnMissingWholeNumbers: true,
    escalateOnMissingSubParts: true,
    escalateOnFailedPages: true,
    escalateOnShortText: true,
    maxShortTextShare: 0.15,
    escalateOnShortVsHistory: true,
    minWordsRatioVsHistory: 0.75,
    alwaysPrimarySubjects: "writing, english, communicat, kannada, hindi, sanskrit, constitution, environmental, management, entrepreneur, economics, ethics, humanit",
    helperModel: "gemini-4-hydrogen",
    recitationRecoveryModel: "gemini-2.5-flash",
  },
  questionComparison: { mode: "auto", model: "gemini-4-carbon", thinkingLevel: "" },
  syllabusReport: { mode: "auto", model: "gemini-4-carbon", thinkingLevel: "" },
  predictionReport: { mode: "auto", model: "gemini-2.5-flash", thinkingLevel: "" },
  modelQuestionPaper: { mode: "auto", model: "gemini-2.5-flash", thinkingLevel: "" },
};

export const AI_SETTINGS_LABELS: Record<AiSettingsKey, { title: string; description: string; usedBy: string }> = {
  headerRead: { title: "Header read", description: "Reads subject, year, session, scheme and exam code from an uploaded paper's header.", usedBy: "Uploads, admin import, student contributions" },
  questionExtraction: { title: "Question extraction", description: "Extracts questions from each page, with fallback and escalation rules.", usedBy: "Paper processing, reprocess queue" },
  questionComparison: { title: "Question paper comparison", description: "Compares two question papers and explains differences.", usedBy: "Compare question paper page" },
  syllabusReport: { title: "Syllabus search report", description: "Matches questions to the syllabus and writes the report.", usedBy: "Syllabus search" },
  predictionReport: { title: "Prediction report", description: "Retrospective AI report on how well predictions matched past papers.", usedBy: "AI reports" },
  modelQuestionPaper: { title: "Model question paper", description: "Generates model/predicted question papers.", usedBy: "Predicted exam paper" },
};

const DEFAULT_CACHE_TTL_MS = 30_000;
let cache: { at: number; value: AiSettings } | null = null;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pickModel(v: unknown, fallback: string): string {
  return typeof v === "string" && AI_MODEL_IDS.includes(v) ? v : fallback;
}

function pickThinking(v: unknown, model: string, fallback: string): string {
  const levels = AI_MODELS.find((m) => m.id === model)?.thinkingLevels ?? [];
  if (!levels.length) return "";
  return typeof v === "string" && levels.includes(v) ? v : fallback;
}

function pickBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

function pickNumber(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pickMode(v: unknown, fallback: "auto" | "manual"): "auto" | "manual" {
  return v === "auto" || v === "manual" ? v : fallback;
}

function pickString(v: unknown, fallback: string, maxLength = 2000): string {
  return typeof v === "string" && v.trim() ? v.slice(0, maxLength) : fallback;
}

/** Validates one feature's stored jsonb against defaults + allow-list. */
export function sanitizeAiSetting<K extends AiSettingsKey>(key: K, raw: unknown): AiSettings[K] {
  const d = AI_SETTINGS_DEFAULTS[key];
  const v = isPlainObject(raw) ? raw : {};
  switch (key) {
    case "headerRead":
      const header = d as { mode: "auto" | "manual"; model: string };
      return { mode: pickMode(v.mode, header.mode), model: pickModel(v.model, header.model) } as AiSettings[K];
    case "questionExtraction": {
      const e = d as QuestionExtractionSettings;
      const primaryModel = pickModel(v.primaryModel, e.primaryModel);
      const fallbackModel = pickModel(v.fallbackModel, e.fallbackModel);
      return {
        mode: pickMode(v.mode, e.mode),
        primaryModel,
        fallbackModel,
        primaryThinkingLevel: pickThinking(v.primaryThinkingLevel, primaryModel, e.primaryThinkingLevel),
        cheapFirstEnabled: pickBool(v.cheapFirstEnabled, e.cheapFirstEnabled),
        cheapModel: pickModel(v.cheapModel, e.cheapModel),
        escalateModel: pickModel(v.escalateModel, e.escalateModel),
        escalateOnMissingWholeNumbers: pickBool(v.escalateOnMissingWholeNumbers, e.escalateOnMissingWholeNumbers),
        escalateOnMissingSubParts: pickBool(v.escalateOnMissingSubParts, e.escalateOnMissingSubParts),
        escalateOnFailedPages: pickBool(v.escalateOnFailedPages, e.escalateOnFailedPages),
        escalateOnShortText: pickBool(v.escalateOnShortText, e.escalateOnShortText),
        maxShortTextShare: pickNumber(v.maxShortTextShare, e.maxShortTextShare, 0, 1),
        escalateOnShortVsHistory: pickBool(v.escalateOnShortVsHistory, e.escalateOnShortVsHistory),
        minWordsRatioVsHistory: pickNumber(v.minWordsRatioVsHistory, e.minWordsRatioVsHistory, 0.1, 2),
        alwaysPrimarySubjects: pickString(v.alwaysPrimarySubjects, e.alwaysPrimarySubjects, 1000),
        helperModel: pickModel(v.helperModel, e.helperModel),
        recitationRecoveryModel: pickModel(v.recitationRecoveryModel, e.recitationRecoveryModel),
      } as AiSettings[K];
    }
    default: {
      const report = d as ReportSettings;
      const model = pickModel(v.model, report.model);
      return {
        mode: pickMode(v.mode, report.mode),
        model,
        thinkingLevel: pickThinking(v.thinkingLevel, model, report.thinkingLevel),
      } as AiSettings[K];
    }
  }
}

export function sanitizeAiSettings(raw: Record<string, unknown> | null | undefined): AiSettings {
  const out = {} as AiSettings;
  for (const key of Object.keys(AI_SETTINGS_DEFAULTS) as AiSettingsKey[]) {
    (out as any)[key] = sanitizeAiSetting(key, raw?.[key]);
  }
  return out;
}

/**
 * Loads settings (cached briefly per isolate). `supabase` must be a
 * service-role client. Any failure returns code defaults.
 */
export async function loadAiSettings(supabase: any, opts: { ttlMs?: number } = {}): Promise<AiSettings> {
  const ttl = opts.ttlMs ?? DEFAULT_CACHE_TTL_MS;
  if (cache && Date.now() - cache.at < ttl) return cache.value;
  try {
    const { data, error } = await supabase.from("ai_model_settings").select("key, value").limit(50);
    if (error) throw new Error(error.message);
    const raw: Record<string, unknown> = {};
    for (const row of data ?? []) raw[row.key] = row.value;
    const value = sanitizeAiSettings(raw);
    cache = { at: Date.now(), value };
    return value;
  } catch (err) {
    console.warn(`[ai-settings] using defaults: ${(err as Error).message}`);
    return AI_SETTINGS_DEFAULTS;
  }
}

/** Cheap text-only metadata read (header read): these models accept JSON mode. */
export function isHeaderReadModel(model: string): boolean {
  return AI_MODEL_IDS.includes(model);
}

/** Gemini 4 models only accept thinkingLevel; other models ignore it. */
export function thinkingConfigFor(model: string, level: string): Record<string, unknown> {
  if (!level || !model.startsWith("gemini-4")) return {};
  return { thinkingConfig: { thinkingLevel: level } };
}
