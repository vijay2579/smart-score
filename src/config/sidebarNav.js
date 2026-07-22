import {
  ROUTES,
  UNIT_SEARCH_LABEL,
  INSIGHTS_LABEL,
  STARRED_QUESTIONS_LABEL,
  AI_PREDICTED_QUESTIONS_LABEL,
  KEY_TOPICS_LABEL,
  KEYWORD_TRENDS_LABEL,
  PREDICTION_ANALYSIS_LABEL,
} from "../routes/paths";
import {
  BookOpenIcon,
  StarIcon,
  ChartIcon,
  CoinIcon,
  DashboardIcon,
  FeedbackIcon,
  GlobeIcon,
  KeywordIcon,
  PaperIcon,
  PaymentsIcon,
  PredictIcon,
  FeaturedIcon,
  RepeatIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  TargetIcon,
  TopicIcon,
  UsersIcon,
} from "../components/icons/sidebar";

export const OVERVIEW_NAV_ITEM = { to: ROUTES.dashboard, label: "Overview", icon: DashboardIcon };
export const SUBSCRIPTIONS_NAV_ITEM = { to: ROUTES.subscriptions, label: "Subscriptions", icon: CoinIcon };

export const PAST_PAPER_NAV_ITEMS = [
  { to: ROUTES.mostAppeared, label: "Top Questions", icon: RepeatIcon },
  { to: ROUTES.mostTopics, label: KEY_TOPICS_LABEL, icon: TopicIcon },
  { to: ROUTES.mostKeywords, label: KEYWORD_TRENDS_LABEL, icon: KeywordIcon },
  { to: ROUTES.browsePaper, label: "Paper Archive", icon: PaperIcon },
  { to: ROUTES.bookmarks, label: STARRED_QUESTIONS_LABEL, icon: StarIcon },
];

export const AI_INSIGHT_NAV_ITEMS = [
  { to: ROUTES.syllabusSearch, label: UNIT_SEARCH_LABEL, icon: SearchIcon, dataTour: "sidebar-units-modules" },
  { to: ROUTES.insights, label: INSIGHTS_LABEL, icon: ChartIcon, dataTour: "sidebar-insights" },
  {
    to: ROUTES.predictionAnalysis,
    label: PREDICTION_ANALYSIS_LABEL,
    icon: TargetIcon,
    trailingIcon: FeaturedIcon,
    dataTour: "sidebar-prediction-analysis",
  },
  {
    to: ROUTES.predicted,
    label: AI_PREDICTED_QUESTIONS_LABEL,
    icon: PredictIcon,
    trailingIcon: FeaturedIcon,
    dataTour: "sidebar-predicted-exam-paper",
  },
];

export const PAST_PAPER_PATHS = PAST_PAPER_NAV_ITEMS.map((item) => item.to);
export const AI_INSIGHT_PATHS = AI_INSIGHT_NAV_ITEMS.map((item) => item.to);

export const ADMIN_NAV_ITEMS = [
  { to: ROUTES.adminPricing, label: "Pricing", icon: CoinIcon },
  { to: ROUTES.adminSettings, label: "Settings", icon: SettingsIcon },
  { to: ROUTES.adminUsers, label: "Users", icon: UsersIcon },
  { to: ROUTES.adminPaperIssues, label: "Paper processing", icon: PaperIcon },
  { to: ROUTES.adminSecurityEvents, label: "Security activity", icon: ShieldIcon },
  { to: ROUTES.adminFeedback, label: "Payment disputes", icon: FeedbackIcon },
  { to: ROUTES.adminPayments, label: "Subject unlocks", icon: PaymentsIcon },
  { to: ROUTES.adminCreditPayments, label: "Search credit packs", icon: CoinIcon },
];

export { BookOpenIcon, GlobeIcon };
