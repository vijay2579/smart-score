const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
};

function strokeIcon(paths, displayName) {
  function Icon(props) {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true" {...STROKE} {...props}>
        {paths}
      </svg>
    );
  }
  Icon.displayName = displayName;
  return Icon;
}

export const DashboardIcon = strokeIcon(
  <>
    <rect x="3" y="3" width="7" height="9" rx="1.5" />
    <rect x="14" y="3" width="7" height="5" rx="1.5" />
    <rect x="14" y="12" width="7" height="9" rx="1.5" />
    <rect x="3" y="16" width="7" height="5" rx="1.5" />
  </>,
  "DashboardIcon",
);

export const CalculatorIcon = strokeIcon(
  <>
    <rect x="5" y="2" width="14" height="20" rx="2" />
    <path d="M8 6h8v4H8zM8 14h1m3 0h1m3 0h.01M8 18h1m3 0h1m3 0h.01" />
  </>,
  "CalculatorIcon",
);

export const LogoutIcon = strokeIcon(
  <>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <path d="M16 17l5-5-5-5" />
    <path d="M21 12H9" />
  </>,
  "LogoutIcon",
);

export const RepeatIcon = strokeIcon(
  <>
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="M7 22l-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </>,
  "RepeatIcon",
);

export const TopicIcon = strokeIcon(
  <>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </>,
  "TopicIcon",
);

export const KeywordIcon = strokeIcon(
  <>
    <path d="M20.6 12.5l-8.4 8.4a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.3a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.4z" />
    <circle cx="15.5" cy="7.5" r="1.5" />
  </>,
  "KeywordIcon",
);

export const PredictIcon = strokeIcon(<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />, "PredictIcon");

/** Filled sparkle — marks high-priority prediction features in the sidebar. */
export function FeaturedIcon(props) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
      <path d="M19.2 14.2l.85 2.45 2.45.85-2.45.85-.85 2.45-.85-2.45-2.45-.85 2.45-.85z" />
      <path d="M5.5 4.2l.55 1.55 1.55.55-1.55.55-.55 1.55-.55-1.55-1.55-.55 1.55-.55z" />
    </svg>
  );
}

export const PaperIcon = strokeIcon(
  <>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <path d="M14 2v6h6" />
    <path d="M9 13h6" />
    <path d="M9 17h6" />
  </>,
  "PaperIcon",
);

export const StarIcon = strokeIcon(
  <path d="M12 3.5l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z" />,
  "StarIcon",
);

export const ResultIcon = strokeIcon(
  <>
    <path d="M8 6h11" />
    <path d="M8 12h11" />
    <path d="M8 18h7" />
    <path d="M4 6h.01" />
    <path d="M4 12h.01" />
    <path d="M4 18h.01" />
    <rect x="3" y="3" width="18" height="18" rx="2.5" />
  </>,
  "ResultIcon",
);

export const UpgradeIcon = strokeIcon(
  <>
    <path d="M12 19V5" />
    <path d="M5 12l7-7 7 7" />
  </>,
  "UpgradeIcon",
);

export const CoinIcon = strokeIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
    <path d="M12 6.5v11" />
  </>,
  "CoinIcon",
);

export const ActivityIcon = strokeIcon(
  <>
    <path d="M3 12h4l3-7 4 14 3-7h4" />
  </>,
  "ActivityIcon",
);

export const UsersIcon = strokeIcon(
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
    <path d="M16.5 5.5a3.5 3.5 0 0 1 0 7" />
    <path d="M21 20c0-2.8-2-5-4.5-5.8" />
  </>,
  "UsersIcon",
);

export const PaymentsIcon = strokeIcon(
  <>
    <rect x="2.5" y="5" width="19" height="14" rx="2" />
    <path d="M2.5 10h19" />
    <path d="M6 15h4" />
  </>,
  "PaymentsIcon",
);

export const BookOpenIcon = strokeIcon(
  <>
    <path d="M2 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H2z" />
    <path d="M22 4h-7a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h7z" />
  </>,
  "BookOpenIcon",
);

export const ChartIcon = strokeIcon(
  <>
    <path d="M4 19V5" />
    <path d="M4 19h16" />
    <path d="M8 17V11" />
    <path d="M12 17V7" />
    <path d="M16 17v-4" />
  </>,
  "ChartIcon",
);

export const TargetIcon = strokeIcon(
  <>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22" />
  </>,
  "TargetIcon",
);

export const SearchIcon = strokeIcon(
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.35-4.35" />
  </>,
  "SearchIcon",
);

export const GlobeIcon = strokeIcon(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18" />
    <path d="M12 3a14 14 0 0 1 0 18" />
    <path d="M12 3a14 14 0 0 0 0 18" />
  </>,
  "GlobeIcon",
);

export const SettingsIcon = strokeIcon(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
  </>,
  "SettingsIcon",
);

export const FeedbackIcon = strokeIcon(
  <>
    <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
    <path d="M9 9h6" />
    <path d="M9 13h4" />
  </>,
  "FeedbackIcon",
);

export const ShieldIcon = strokeIcon(
  <>
    <path d="M12 2.5l7.5 3.2v6c0 5-3.2 8.4-7.5 9.8-4.3-1.4-7.5-4.8-7.5-9.8v-6z" />
    <path d="M9 12l2 2 4-4.5" />
  </>,
  "ShieldIcon",
);

export function SidebarSectionChevron({ open }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`sidebar-section__chevron${open ? " sidebar-section__chevron--open" : ""}`}
      aria-hidden="true"
    >
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

export function CollapseToggleIcon({ collapsed }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {collapsed ? <path d="M9 6l6 6-6 6" /> : <path d="M15 18l-6-6 6-6" />}
    </svg>
  );
}

/** Traffic & visitors: an eye (who is looking). */
export const TrafficIcon = strokeIcon(
  <>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </>,
  "TrafficIcon",
);
