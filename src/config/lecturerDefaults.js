/** Fallback values when lecturer_settings has not loaded yet. */
export const LECTURER_DEFAULTS = {
  lecturerAnswersEnabled: false,
  maxAnswersPerQuestion: 3,
  approvalsRequired: 3,
  maxAnswerParts: 20,
  pointsOnPublish: 50,
  pointsOnApprovalGiven: 10,
  pointsOnSuggestion: 5,
  pointsPerLike: 2,
  royaltyAmountPerView: 0.5,
  royaltyCurrency: "INR",
  badgeBronzeThreshold: 100,
  badgeSilverThreshold: 500,
  badgeGoldThreshold: 2000,
  badgeExpertThreshold: 10000,
  loyaltyBronzeLikes: 10,
  loyaltySilverLikes: 50,
  loyaltyGoldLikes: 200,
  loyaltyPlatinumLikes: 500,
  publishedAnswersForFullAccess: 10,
};

export const LIFETIME_BADGE_LABELS = {
  none: "New lecturer",
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  expert: "Expert",
};

export const LOYALTY_TIER_LABELS = {
  none: "—",
  bronze: "Bronze loyalty",
  silver: "Silver loyalty",
  gold: "Gold loyalty",
  platinum: "Platinum loyalty",
};
