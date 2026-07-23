import { PAYWALL_DEFAULTS } from "../config/paywallDefaults";

export function normalizePaywallSettings(row) {
  return {
    paymentsEnabled: row?.payments_enabled ?? PAYWALL_DEFAULTS.paymentsEnabled,
    freeQuestionLimit: Number(row?.free_question_limit ?? PAYWALL_DEFAULTS.freeQuestionLimit),
    freeTopicsCount: Number(row?.free_topics_count ?? PAYWALL_DEFAULTS.freeTopicsCount),
    freeKeywordsCount: Number(row?.free_keywords_count ?? PAYWALL_DEFAULTS.freeKeywordsCount),
    freeQuestionsPerSection: Number(
      row?.free_questions_per_section ?? PAYWALL_DEFAULTS.freeQuestionsPerSection,
    ),
    freePapersCount: Number(row?.free_papers_count ?? PAYWALL_DEFAULTS.freePapersCount),
  };
}
