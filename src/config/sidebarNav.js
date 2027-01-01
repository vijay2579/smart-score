import {
  ROUTES,
  UNIT_SEARCH_LABEL,
  PREDICTED_QUESTIONS_LABEL,
  INSIGHTS_LABEL,
  STARRED_QUESTIONS_LABEL,
  KEY_TOPICS_LABEL,
  KEYWORD_TRENDS_LABEL,
  VTU_RESULTS_LABEL,
  ADMIN_COMMERCE_NAV_LABEL,
  ADMIN_CONTENT_NAV_LABEL,
  ADMIN_PEOPLE_NAV_LABEL,
} from "../routes/paths";
import {
  BookOpenIcon,
  StarIcon,
  ChartIcon,
  CoinIcon,
  DashboardIcon,
  CalculatorIcon,
  GlobeIcon,
  KeywordIcon,
  PaperIcon,
  PaymentsIcon,
  PredictIcon,
  RepeatIcon,
  ResultIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  FeedbackIcon,
  TargetIcon,
  TopicIcon,
  UsersIcon,
  ActivityIcon,
  TrafficIcon,
} from "../components/icons/sidebar";

export const OVERVIEW_NAV_ITEM = { to: ROUTES.dashboard, label: "Overview", icon: DashboardIcon };
export const SUBSCRIPTIONS_NAV_ITEM = { to: ROUTES.subscriptions, label: "Subscriptions", icon: CoinIcon };
export const PROFILE_NAV_ITEM = { to: ROUTES.details, label: "Profile", icon: UsersIcon };
export const CGPA_CALCULATOR_NAV_ITEM = { to: ROUTES.cgpaCalculator, label: "CGPA Calculator", icon: CalculatorIcon };
export const VTU_RESULTS_NAV_ITEM = {
  to: ROUTES.vtuResults,
  label: VTU_RESULTS_LABEL,
  icon: ResultIcon,
};

export const PAST_PAPER_NAV_ITEMS = [
  { to: ROUTES.mostAppeared, label: "Top Questions", icon: RepeatIcon },
  { to: ROUTES.mostTopics, label: KEY_TOPICS_LABEL, icon: TopicIcon },
  { to: ROUTES.mostKeywords, label: KEYWORD_TRENDS_LABEL, icon: KeywordIcon },
  { to: ROUTES.browsePaper, label: "Previous papers", icon: PaperIcon },
  { to: ROUTES.bookmarks, label: STARRED_QUESTIONS_LABEL, icon: StarIcon },
];

export const AI_INSIGHT_NAV_ITEMS = [
  { to: ROUTES.predicted, label: PREDICTED_QUESTIONS_LABEL, icon: PredictIcon, dataTour: "sidebar-predicted-questions" },
  { to: ROUTES.syllabusSearch, label: UNIT_SEARCH_LABEL, icon: SearchIcon, dataTour: "sidebar-units-modules" },
  { to: ROUTES.insights, label: INSIGHTS_LABEL, icon: ChartIcon, dataTour: "sidebar-insights" },
];

export const PAST_PAPER_PATHS = PAST_PAPER_NAV_ITEMS.map((item) => item.to);
export const AI_INSIGHT_PATHS = AI_INSIGHT_NAV_ITEMS.map((item) => item.to);

// Flip to true to show payment links in the admin sidebar again.
const SHOW_ADMIN_PAYMENT_NAV = false;

export const ADMIN_COMMERCE_NAV_ITEMS = [
  { to: ROUTES.adminInsights, label: "Insights", icon: ChartIcon },
  { to: ROUTES.adminPayments, label: "Subject unlocks", icon: PaymentsIcon },
  { to: ROUTES.adminCreditPayments, label: "Search credit packs", icon: CoinIcon, hidden: !SHOW_ADMIN_PAYMENT_NAV },
  { to: ROUTES.adminFeedback, label: "Payment disputes", icon: FeedbackIcon, hidden: !SHOW_ADMIN_PAYMENT_NAV },
  { to: ROUTES.adminSettings, label: "Settings", icon: SettingsIcon },
].filter((item) => !item.hidden);

export const ADMIN_CONTENT_NAV_ITEMS = [
  { to: ROUTES.adminPaperPredictions, label: "Paper predictions", icon: PredictIcon },
  { to: ROUTES.adminAiTools, label: "AI reports", icon: TargetIcon },
  { to: ROUTES.adminImportPapers, label: "Import papers", icon: PaperIcon },
  { to: ROUTES.adminPaperIssues, label: "Paper processing", icon: PaperIcon },
  { to: ROUTES.adminReprocessQueue, label: "Reprocess queue", icon: RepeatIcon },
  { to: ROUTES.adminAiModels, label: "AI models", icon: SettingsIcon },
  { to: ROUTES.adminPaperCoverage, label: "Paper coverage", icon: TargetIcon },
  { to: ROUTES.adminPaperContributions, label: "Student uploads", icon: PaperIcon },
  { to: ROUTES.adminShareLinks, label: "Shared links", icon: RepeatIcon },
  { to: ROUTES.adminCommonSubjects, label: "Common subjects", icon: BookOpenIcon },
];

export const ADMIN_PEOPLE_NAV_ITEMS = [
  { to: ROUTES.adminUsers, label: "Users", icon: UsersIcon },
  { to: ROUTES.adminTraffic, label: "Traffic & visitors", icon: TrafficIcon },
  { to: ROUTES.adminUserActivity, label: "User activity", icon: ActivityIcon },
  { to: ROUTES.adminSecurityEvents, label: "Security activity", icon: ShieldIcon },
];

export const ADMIN_NAV_SECTIONS = [
  {
    id: "admin-commerce",
    label: ADMIN_COMMERCE_NAV_LABEL,
    icon: CoinIcon,
    items: ADMIN_COMMERCE_NAV_ITEMS,
  },
  {
    id: "admin-content",
    label: ADMIN_CONTENT_NAV_LABEL,
    icon: PaperIcon,
    items: ADMIN_CONTENT_NAV_ITEMS,
  },
  {
    id: "admin-people",
    label: ADMIN_PEOPLE_NAV_LABEL,
    icon: UsersIcon,
    items: ADMIN_PEOPLE_NAV_ITEMS,
  },
];

/** Flat list of every admin nav leaf (width measurement, redirects). */
export const ADMIN_NAV_ITEMS = ADMIN_NAV_SECTIONS.flatMap((section) => section.items);
export const ADMIN_NAV_PATHS = ADMIN_NAV_ITEMS.map((item) => item.to);

export { BookOpenIcon, GlobeIcon };
