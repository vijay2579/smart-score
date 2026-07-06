import { ROUTES, UNIT_SEARCH_LABEL, INSIGHTS_LABEL, STARRED_QUESTIONS_LABEL } from "../routes/paths";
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
  RepeatIcon,
  SearchIcon,
  SettingsIcon,
  TopicIcon,
  UsersIcon,
} from "../components/icons/sidebar";

export const OVERVIEW_NAV_ITEM = { to: ROUTES.dashboard, label: "Overview", icon: DashboardIcon };
export const SUBSCRIPTIONS_NAV_ITEM = { to: ROUTES.subscriptions, label: "Subscriptions", icon: CoinIcon };

export const LECTURER_NAV_ITEM = { to: ROUTES.lecturerDashboard, label: "Lecturer hub", icon: TopicIcon };

export const PAST_PAPER_NAV_ITEMS = [
  { to: ROUTES.mostAppeared, label: "Top Questions", icon: RepeatIcon },
  { to: ROUTES.mostTopics, label: "Key Topics", icon: TopicIcon },
  { to: ROUTES.mostKeywords, label: "Keyword Trends", icon: KeywordIcon },
  { to: ROUTES.predicted, label: "Model Papers", icon: PredictIcon },
  { to: ROUTES.browsePaper, label: "Paper Archive", icon: PaperIcon },
  { to: ROUTES.bookmarks, label: STARRED_QUESTIONS_LABEL, icon: StarIcon },
];

export const AI_INSIGHT_NAV_ITEMS = [
  { to: ROUTES.syllabusSearch, label: UNIT_SEARCH_LABEL, icon: SearchIcon, dataTour: "sidebar-units-modules" },
  { to: ROUTES.insights, label: INSIGHTS_LABEL, icon: ChartIcon, dataTour: "sidebar-insights" },
];

export const PAST_PAPER_PATHS = PAST_PAPER_NAV_ITEMS.map((item) => item.to);
export const AI_INSIGHT_PATHS = AI_INSIGHT_NAV_ITEMS.map((item) => item.to);

export const ADMIN_NAV_ITEMS = [
  { to: ROUTES.adminPricing, label: "Pricing", icon: CoinIcon },
  { to: ROUTES.adminSettings, label: "Settings", icon: SettingsIcon },
  { to: ROUTES.adminLecturerSettings, label: "Lecturer settings", icon: SettingsIcon },
  { to: ROUTES.adminLecturers, label: "Lecturers", icon: UsersIcon },
  { to: ROUTES.adminUsers, label: "Users", icon: UsersIcon },
  { to: ROUTES.adminFeedback, label: "Payment disputes", icon: FeedbackIcon },
  { to: ROUTES.adminPayments, label: "Subject unlocks", icon: PaymentsIcon },
  { to: ROUTES.adminCreditPayments, label: "Search credit packs", icon: CoinIcon },
];

export { BookOpenIcon, GlobeIcon };
