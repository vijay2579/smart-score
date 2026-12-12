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
    donationButtonEnabled: row?.donation_button_enabled ?? PAYWALL_DEFAULTS.donationButtonEnabled,
  };
}

export function validatePaywallSettings(settings) {
  const fields = [
    ["freeQuestionLimit", "Free question limit"],
    ["freeTopicsCount", "Free topics count"],
    ["freeKeywordsCount", "Free keywords count"],
    ["freeQuestionsPerSection", "Free questions per section"],
    ["freePapersCount", "Free papers count"],
  ];

  for (const [key, label] of fields) {
    const value = Number(settings[key]);
    if (Number.isNaN(value) || value < 0) {
      return { ok: false, message: `${label} must be 0 or more.` };
    }
  }

  return { ok: true };
}
