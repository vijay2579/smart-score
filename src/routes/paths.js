export const ROUTES = {
  home: "/",
  signIn: "/account/signin",
  legacySignIn: "/signin",
  adminSignIn: "/admin/signin",
  shareReport: "/share/:token",
  details: "/details",
  dashboard: "/dashboard",
  subscriptions: "/subscriptions",
  mostAppeared: "/questions/most-appeared",
  predictionAnalysis: "/questions/prediction-analysis",
  mostTopics: "/questions/most-asked-topics",
  mostKeywords: "/questions/most-asked-keywords",
  predicted: "/questions/predicted",
  browsePaper: "/questions/browse-paper",
  questionAppearances: "/questions/appearances",
  bookmarks: "/bookmarks",
  syllabusSearch: "/search/syllabus",
  insights: "/insights",
  compareQuestionPaper: "/compare-question-paper",
  vtuResults: "/results",
  cgpaCalculator: "/cgpa-calculator",
  adminUsers: "/admin/users",
  adminPayments: "/admin/payments",
  adminCreditPayments: "/admin/credit-payments",
  adminAiTools: "/admin/ai-tools",
  adminPaperPredictions: "/admin/paper-predictions",
  adminInsights: "/admin/insights",
  adminSettings: "/admin/settings",
  adminFeedback: "/admin/feedback",
  adminPaperIssues: "/admin/paper-issues",
  adminReprocessQueue: "/admin/reprocess-queue",
  adminAiModels: "/admin/ai-models",
  adminPaperCoverage: "/admin/paper-coverage",
  adminImportPapers: "/admin/import-papers",
  adminPaperContributions: "/admin/paper-contributions",
  adminSecurityEvents: "/admin/security-events",
  adminShareLinks: "/admin/share-links",
  adminUserActivity: "/admin/user-activity",
  adminTraffic: "/admin/traffic",
  adminCommonSubjects: "/admin/common-subjects",
  privacyPolicy: "/privacy-policy",
  terms: "/terms",
  refundPolicy: "/refund-policy",
  about: "/about",
  contact: "/contact",
};

/** Student-facing syllabus search label (custom module/topic search). */
export const UNIT_SEARCH_LABEL = "Syllabus Search";
export const UNIT_SEARCH_TITLE = "Syllabus Search";

/** Dedicated syllabus-based 40-question Predicted Questions page under Useful AI insights. */
export const PREDICTED_QUESTIONS_LABEL = "Predicted Questions";

/** Saved Predicted Questions search reports (sidebar + list page). */
export const INSIGHTS_LABEL = "Predicted Questions Reports";
export const INSIGHTS_TITLE = "Predicted Questions Reports";

/** Starred questions students save to revise later (sidebar + list page). */
export const STARRED_QUESTIONS_LABEL = "Starred questions";

/** Retrospective prediction vs a previous-semester exam paper (Useful AI insights nav). */
export const PREDICTION_ANALYSIS_LABEL = "Previous Paper Prediction";

/** Parent nav section for the predicted exam paper tools. */
export const MODEL_PAPERS_LABEL = "Predicted Exam Paper";

/** Student-facing page for the ranked upcoming-paper prediction shortlist. */
export const AI_PREDICTED_QUESTIONS_LABEL = "Predicted Questions";

/** AI-ranked topic clusters from parsed past papers (sidebar). */
export const KEY_TOPICS_LABEL = "AI Key Topics";

/** AI-extracted keyword trends from parsed past papers (sidebar). */
export const KEYWORD_TRENDS_LABEL = "AI Keyword Trends";

/** Student VTU USN marksheet lookup + peer ranks. */
export const VTU_RESULTS_LABEL = "VTU Results";
export const VTU_RESULTS_TITLE = "Your VTU results";

/** Sidebar section group labels. */
export const PAST_PAPERS_NAV_LABEL = "Past year papers";
export const AI_INSIGHTS_NAV_LABEL = "Useful AI insights";

/** Admin sidebar section group labels. */
export const ADMIN_COMMERCE_NAV_LABEL = "Commerce";
export const ADMIN_CONTENT_NAV_LABEL = "Content";
export const ADMIN_PEOPLE_NAV_LABEL = "People";
