import { LECTURER_DEFAULTS } from "../config/lecturerDefaults";

const NUMERIC_FIELDS = [
  ["maxAnswersPerQuestion", "Max answers per question"],
  ["approvalsRequired", "Approvals required"],
  ["maxAnswerParts", "Max answer parts"],
  ["pointsOnPublish", "Points on publish"],
  ["pointsOnApprovalGiven", "Points per approval given"],
  ["pointsOnSuggestion", "Points per suggestion"],
  ["pointsPerLike", "Points per like"],
  ["royaltyAmountPerView", "Royalty per view"],
  ["badgeBronzeThreshold", "Bronze badge threshold"],
  ["badgeSilverThreshold", "Silver badge threshold"],
  ["badgeGoldThreshold", "Gold badge threshold"],
  ["badgeExpertThreshold", "Expert badge threshold"],
  ["loyaltyBronzeLikes", "Bronze loyalty likes"],
  ["loyaltySilverLikes", "Silver loyalty likes"],
  ["loyaltyGoldLikes", "Gold loyalty likes"],
  ["loyaltyPlatinumLikes", "Platinum loyalty likes"],
  ["publishedAnswersForFullAccess", "Published answers for full access"],
];

export function normalizeLecturerSettings(row) {
  return {
    lecturerAnswersEnabled: row?.lecturer_answers_enabled ?? LECTURER_DEFAULTS.lecturerAnswersEnabled,
    maxAnswersPerQuestion: Number(row?.max_answers_per_question ?? LECTURER_DEFAULTS.maxAnswersPerQuestion),
    approvalsRequired: Number(row?.approvals_required ?? LECTURER_DEFAULTS.approvalsRequired),
    maxAnswerParts: Number(row?.max_answer_parts ?? LECTURER_DEFAULTS.maxAnswerParts),
    pointsOnPublish: Number(row?.points_on_publish ?? LECTURER_DEFAULTS.pointsOnPublish),
    pointsOnApprovalGiven: Number(row?.points_on_approval_given ?? LECTURER_DEFAULTS.pointsOnApprovalGiven),
    pointsOnSuggestion: Number(row?.points_on_suggestion ?? LECTURER_DEFAULTS.pointsOnSuggestion),
    pointsPerLike: Number(row?.points_per_like ?? LECTURER_DEFAULTS.pointsPerLike),
    royaltyAmountPerView: Number(row?.royalty_amount_per_view ?? row?.royalty_amount_per_like ?? LECTURER_DEFAULTS.royaltyAmountPerView),
    royaltyCurrency: row?.royalty_currency ?? LECTURER_DEFAULTS.royaltyCurrency,
    badgeBronzeThreshold: Number(row?.badge_bronze_threshold ?? LECTURER_DEFAULTS.badgeBronzeThreshold),
    badgeSilverThreshold: Number(row?.badge_silver_threshold ?? LECTURER_DEFAULTS.badgeSilverThreshold),
    badgeGoldThreshold: Number(row?.badge_gold_threshold ?? LECTURER_DEFAULTS.badgeGoldThreshold),
    badgeExpertThreshold: Number(row?.badge_expert_threshold ?? LECTURER_DEFAULTS.badgeExpertThreshold),
    loyaltyBronzeLikes: Number(row?.loyalty_bronze_likes ?? LECTURER_DEFAULTS.loyaltyBronzeLikes),
    loyaltySilverLikes: Number(row?.loyalty_silver_likes ?? LECTURER_DEFAULTS.loyaltySilverLikes),
    loyaltyGoldLikes: Number(row?.loyalty_gold_likes ?? LECTURER_DEFAULTS.loyaltyGoldLikes),
    loyaltyPlatinumLikes: Number(row?.loyalty_platinum_likes ?? LECTURER_DEFAULTS.loyaltyPlatinumLikes),
    publishedAnswersForFullAccess: Number(
      row?.published_answers_for_full_access ?? LECTURER_DEFAULTS.publishedAnswersForFullAccess,
    ),
  };
}

export function lecturerSettingsToRow(settings) {
  return {
    id: 1,
    lecturer_answers_enabled: Boolean(settings.lecturerAnswersEnabled),
    max_answers_per_question: Number(settings.maxAnswersPerQuestion),
    approvals_required: Number(settings.approvalsRequired),
    max_answer_parts: Number(settings.maxAnswerParts),
    points_on_publish: Number(settings.pointsOnPublish),
    points_on_approval_given: Number(settings.pointsOnApprovalGiven),
    points_on_suggestion: Number(settings.pointsOnSuggestion),
    points_per_like: Number(settings.pointsPerLike),
    royalty_amount_per_view: Number(settings.royaltyAmountPerView),
    royalty_currency: settings.royaltyCurrency || LECTURER_DEFAULTS.royaltyCurrency,
    badge_bronze_threshold: Number(settings.badgeBronzeThreshold),
    badge_silver_threshold: Number(settings.badgeSilverThreshold),
    badge_gold_threshold: Number(settings.badgeGoldThreshold),
    badge_expert_threshold: Number(settings.badgeExpertThreshold),
    loyalty_bronze_likes: Number(settings.loyaltyBronzeLikes),
    loyalty_silver_likes: Number(settings.loyaltySilverLikes),
    loyalty_gold_likes: Number(settings.loyaltyGoldLikes),
    loyalty_platinum_likes: Number(settings.loyaltyPlatinumLikes),
    published_answers_for_full_access: Number(settings.publishedAnswersForFullAccess),
    updated_at: new Date().toISOString(),
  };
}

export function validateLecturerSettings(settings) {
  for (const [key, label] of NUMERIC_FIELDS) {
    const value = Number(settings[key]);
    if (Number.isNaN(value) || value < 0) {
      return { ok: false, message: `${label} must be 0 or more.` };
    }
  }

  if (Number(settings.approvalsRequired) < 1) {
    return { ok: false, message: "Approvals required must be at least 1." };
  }

  if (Number(settings.maxAnswersPerQuestion) < 1) {
    return { ok: false, message: "Max answers per question must be at least 1." };
  }

  if (Number(settings.publishedAnswersForFullAccess) < 0) {
    return { ok: false, message: "Published answers for full access must be 0 or more." };
  }

  const thresholds = [
    settings.badgeBronzeThreshold,
    settings.badgeSilverThreshold,
    settings.badgeGoldThreshold,
    settings.badgeExpertThreshold,
  ].map(Number);

  for (let i = 1; i < thresholds.length; i += 1) {
    if (thresholds[i] < thresholds[i - 1]) {
      return { ok: false, message: "Lifetime badge thresholds must increase (bronze → expert)." };
    }
  }

  const loyalty = [
    settings.loyaltyBronzeLikes,
    settings.loyaltySilverLikes,
    settings.loyaltyGoldLikes,
    settings.loyaltyPlatinumLikes,
  ].map(Number);

  for (let i = 1; i < loyalty.length; i += 1) {
    if (loyalty[i] < loyalty[i - 1]) {
      return { ok: false, message: "Annual loyalty like thresholds must increase." };
    }
  }

  return { ok: true };
}
