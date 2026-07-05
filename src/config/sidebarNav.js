import { ROUTES, UNIT_SEARCH_LABEL, INSIGHTS_LABEL } from "../routes/paths";
import {
  BookOpenIcon,
  BookmarkIcon,
  ChartIcon,
  CoinIcon,
  DashboardIcon,
  GlobeIcon,
  KeywordIcon,
  PaperIcon,
  PaymentsIcon,
  PredictIcon,
  RepeatIcon,
  SearchIcon,
  TopicIcon,
  UsersIcon,
} from "../components/icons/sidebar";

export const OVERVIEW_NAV_ITEM = { to: ROUTES.dashboard, label: "Overview", icon: DashboardIcon };
export const SUBSCRIPTIONS_NAV_ITEM = { to: ROUTES.subscriptions, label: "Subscriptions", icon: CoinIcon };

export const PAST_PAPER_NAV_ITEMS = [
  { to: ROUTES.mostAppeared, label: "Top Questions", icon: RepeatIcon },
  { to: ROUTES.mostTopics, label: "Key Topics", icon: TopicIcon },
  { to: ROUTES.mostKeywords, label: "Keyword Trends", icon: KeywordIcon },
  { to: ROUTES.predicted, label: "Model Papers", icon: PredictIcon },
  { to: ROUTES.browsePaper, label: "Paper Archive", icon: PaperIcon },
  { to: ROUTES.bookmarks, label: "Saved", icon: BookmarkIcon },
];

export const AI_INSIGHT_NAV_ITEMS = [
  { to: ROUTES.syllabusSearch, label: UNIT_SEARCH_LABEL, icon: SearchIcon, dataTour: "sidebar-units-modules" },
  { to: ROUTES.insights, label: INSIGHTS_LABEL, icon: ChartIcon, dataTour: "sidebar-insights" },
];

export const PAST_PAPER_PATHS = PAST_PAPER_NAV_ITEMS.map((item) => item.to);
export const AI_INSIGHT_PATHS = AI_INSIGHT_NAV_ITEMS.map((item) => item.to);

export const ADMIN_NAV_ITEMS = [
  { to: ROUTES.adminPricing, label: "Pricing", icon: CoinIcon },
  { to: ROUTES.adminUsers, label: "Users", icon: UsersIcon },
  { to: ROUTES.adminPayments, label: "Payments", icon: PaymentsIcon },
  { to: ROUTES.adminCreditPayments, label: "Credit payments", icon: CoinIcon },
];

export { BookOpenIcon, GlobeIcon };
