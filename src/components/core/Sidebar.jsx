import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useAuth } from "../../hooks/useAuth";
import { useUpgradeModal } from "../../hooks/useUpgradeModal";
import { ROUTES, UNIT_SEARCH_LABEL, INSIGHTS_LABEL, PAST_PAPERS_NAV_LABEL, AI_INSIGHTS_NAV_LABEL } from "../../routes/paths";
import "../../styles/core/Sidebar.scss";

function DashboardIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  );
}

function LogoutIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

function RepeatIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M17 2l4 4-4 4" />
      <path d="M3 11V9a4 4 0 0 1 4-4h14" />
      <path d="M7 22l-4-4 4-4" />
      <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    </svg>
  );
}

function TopicIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </svg>
  );
}

function KeywordIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20.6 12.5l-8.4 8.4a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.3a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.4z" />
      <circle cx="15.5" cy="7.5" r="1.5" />
    </svg>
  );
}

function PredictIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
    </svg>
  );
}

function PaperIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6" />
      <path d="M9 17h6" />
    </svg>
  );
}

function BookmarkIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function UpgradeIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </svg>
  );
}

function CoinIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
      <path d="M12 6.5v11" />
    </svg>
  );
}

function UsersIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      <path d="M16.5 5.5a3.5 3.5 0 0 1 0 7" />
      <path d="M21 20c0-2.8-2-5-4.5-5.8" />
    </svg>
  );
}

function PaymentsIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 10h19" />
      <path d="M6 15h4" />
    </svg>
  );
}

function ChevronIcon({ open }) {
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

function BookOpenIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M2 4h7a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H2z" />
      <path d="M22 4h-7a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function ChartIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 19V5" />
      <path d="M4 19h16" />
      <path d="M8 17V11" />
      <path d="M12 17V7" />
      <path d="M16 17v-4" />
    </svg>
  );
}

function SearchIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function GlobeIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18" />
      <path d="M12 3a14 14 0 0 0 0 18" />
    </svg>
  );
}

// Overview stays top-level. Past year papers = university exam analytics.
// Useful AI insights = syllabus search + saved analytics reports (internals & finals).
const OVERVIEW_ITEM = { to: ROUTES.dashboard, label: "Overview", icon: DashboardIcon };
const SUBSCRIPTIONS_ITEM = { to: ROUTES.subscriptions, label: "Subscriptions", icon: CoinIcon };

const PAST_PAPER_ITEMS = [
  { to: ROUTES.mostAppeared, label: "Top Questions", icon: RepeatIcon },
  { to: ROUTES.mostTopics, label: "Key Topics", icon: TopicIcon },
  { to: ROUTES.mostKeywords, label: "Keyword Trends", icon: KeywordIcon },
  { to: ROUTES.predicted, label: "Model Papers", icon: PredictIcon },
  { to: ROUTES.browsePaper, label: "Paper Archive", icon: PaperIcon },
  { to: ROUTES.bookmarks, label: "Saved", icon: BookmarkIcon },
];

const AI_INSIGHT_ITEMS = [
  { to: ROUTES.syllabusSearch, label: UNIT_SEARCH_LABEL, icon: SearchIcon, dataTour: "sidebar-units-modules" },
  { to: ROUTES.insights, label: INSIGHTS_LABEL, icon: ChartIcon, dataTour: "sidebar-insights" },
];

const PAST_PAPER_PATHS = PAST_PAPER_ITEMS.map((item) => item.to);
const AI_INSIGHT_PATHS = AI_INSIGHT_ITEMS.map((item) => item.to);

function CollapseToggleIcon({ collapsed }) {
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

function SidebarNavLink({ to, icon: Icon, label, nested = false, admin = false, onClose, collapsed, dataTour }) {
  return (
    <NavLink
      to={to}
      onClick={onClose}
      title={collapsed ? label : undefined}
      data-tour={dataTour}
      className={({ isActive }) => {
        const base = nested ? "sidebar-link sidebar-link--nested" : "sidebar-link";
        const active = admin
          ? isActive
            ? " sidebar-link--admin-active"
            : " sidebar-link--admin"
          : isActive
            ? " sidebar-link--active"
            : "";
        return `${base}${active}`;
      }}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="sidebar__text">{label}</span>
    </NavLink>
  );
}

function NavSection({ id, label, icon: Icon, items, open, onToggle, onClose, collapsed }) {
  return (
    <div
      className={`sidebar-section${collapsed ? " sidebar-section--collapsed" : ""}`}
      data-tour={`sidebar-${id}`}
    >
      <button
        type="button"
        className={`sidebar-section__toggle${open && !collapsed ? " sidebar-section__toggle--open" : ""}`}
        onClick={() => {
          if (!collapsed) onToggle(id);
        }}
        aria-expanded={collapsed ? undefined : open}
        aria-controls={`sidebar-section-${id}`}
        title={collapsed ? label : undefined}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="sidebar__text sidebar-section__label">{label}</span>
        {!collapsed && <ChevronIcon open={open} />}
      </button>

      {!collapsed && open && (
        <div id={`sidebar-section-${id}`} className="sidebar-section__items">
          {items.length === 0 ? (
            <p className="sidebar-section__empty">Coming soon</p>
          ) : (
            items.map(({ to, label: itemLabel, icon: ItemIcon, dataTour: itemDataTour }) => (
              <SidebarNavLink
                key={to}
                to={to}
                icon={ItemIcon}
                label={itemLabel}
                nested
                onClose={onClose}
                collapsed={collapsed}
                dataTour={itemDataTour}
              />
            ))
          )}
        </div>
      )}

      {collapsed && items.length > 0 && (
        <div className="sidebar-section__flyout" role="menu" aria-label={label}>
          <p className="sidebar-section__flyout-title">{label}</p>
          {items.map(({ to, label: itemLabel, icon: ItemIcon, dataTour: itemDataTour }) => (
            <SidebarNavLink
              key={to}
              to={to}
              icon={ItemIcon}
              label={itemLabel}
              onClose={onClose}
              collapsed={collapsed}
              dataTour={itemDataTour}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Admin-only console links, kept visually distinct (uppercase section
// label + violet accent) from the student-facing NAV_ITEMS above so
// it's obvious at a glance this group manages the whole app rather
// than one student's own content.
const ADMIN_NAV_ITEMS = [
  { to: ROUTES.adminPricing, label: "Pricing", icon: CoinIcon },
  { to: ROUTES.adminUsers, label: "Users", icon: UsersIcon },
  { to: ROUTES.adminPayments, label: "Payments", icon: PaymentsIcon },
  { to: ROUTES.adminCreditPayments, label: "Credit payments", icon: CoinIcon },
];

// A left-hand app-shell navigation rail, modeled after GitHub's settings
// sidebar: a slim vertical list of links with a soft highlighted +
// left-accented active state, plus an account/sign-out footer. Slides
// in as an overlay on small screens (controlled by `isOpen`), and sits
// statically next to the content on md+ screens.
function SidebarPanel({ className, onClose, collapsed = false, onToggleCollapse, showCollapseToggle = false, ...rest }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, profile, signOut } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const [openSections, setOpenSections] = useState({
    aiInsights: true,
    pastPapers: true,
  });

  useEffect(() => {
    setOpenSections((current) => ({
      aiInsights: current.aiInsights || AI_INSIGHT_PATHS.includes(pathname),
      pastPapers: current.pastPapers || PAST_PAPER_PATHS.includes(pathname),
    }));
  }, [pathname]);

  function toggleSection(id) {
    setOpenSections((current) => ({ ...current, [id]: !current[id] }));
  }

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.signIn, { replace: true });
  }

  return (
    <aside className={className} {...rest}>
      {showCollapseToggle && (
        <button
          type="button"
          className="sidebar-collapse-toggle"
          onClick={onToggleCollapse}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          <CollapseToggleIcon collapsed={collapsed} />
        </button>
      )}

      <nav className="sidebar__nav flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        <SidebarNavLink
          to={OVERVIEW_ITEM.to}
          icon={OVERVIEW_ITEM.icon}
          label={OVERVIEW_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
          dataTour="sidebar-overview"
        />

        {!profile?.is_admin && (
          <SidebarNavLink
            to={SUBSCRIPTIONS_ITEM.to}
            icon={SUBSCRIPTIONS_ITEM.icon}
            label={SUBSCRIPTIONS_ITEM.label}
            onClose={onClose}
            collapsed={collapsed}
            dataTour="sidebar-subscriptions"
          />
        )}

        <NavSection
          id="ai-insights"
          label={AI_INSIGHTS_NAV_LABEL}
          icon={BookOpenIcon}
          items={AI_INSIGHT_ITEMS}
          open={openSections.aiInsights}
          onToggle={toggleSection}
          onClose={onClose}
          collapsed={collapsed}
        />

        <NavSection
          id="past-papers"
          label={PAST_PAPERS_NAV_LABEL}
          icon={GlobeIcon}
          items={PAST_PAPER_ITEMS}
          open={openSections.pastPapers}
          onToggle={toggleSection}
          onClose={onClose}
          collapsed={collapsed}
        />

        {profile?.is_admin && (
          <div className="sidebar__admin-divider">
            {!collapsed && <p className="sidebar__section-label">Admin</p>}
            <div className="mt-1.5 space-y-0.5">
              {ADMIN_NAV_ITEMS.map(({ to, label, icon: Icon }) => (
                <SidebarNavLink
                  key={to}
                  to={to}
                  icon={Icon}
                  label={label}
                  admin
                  onClose={onClose}
                  collapsed={collapsed}
                />
              ))}
            </div>
          </div>
        )}
      </nav>

      {!profile?.is_admin && (
        <div className="sidebar__upgrade-wrap">
          <button
            type="button"
            onClick={() => openUpgradeModal()}
            className="sidebar-upgrade"
            title={collapsed ? "Unlock subjects" : undefined}
            data-tour="sidebar-upgrade"
          >
            <UpgradeIcon className="h-4 w-4 shrink-0" />
            <span className="sidebar__text">Unlock subjects</span>
          </button>
        </div>
      )}

      <div className="sidebar__footer">
        {!collapsed && <p className="sidebar__email">{user?.email}</p>}
        <button
          type="button"
          onClick={handleSignOut}
          className="sidebar-signout"
          title={collapsed ? "Sign out" : undefined}
        >
          <LogoutIcon className="h-4 w-4 shrink-0" />
          <span className="sidebar__text">Sign out</span>
        </button>
      </div>
    </aside>
  );
}

export default function Sidebar({ isOpen = false, onClose, collapsed = false, onToggleCollapse }) {
  return (
    <>
      {createPortal(
        <>
          <div
            className={`sidebar-overlay${isOpen ? " sidebar-overlay--visible" : ""}`}
            onClick={onClose}
            aria-hidden={!isOpen}
          />

          <SidebarPanel
            onClose={onClose}
            className={`sidebar sidebar--mobile${isOpen ? " sidebar--open" : ""}`}
            aria-hidden={!isOpen}
          />
        </>,
        document.body,
      )}

      <SidebarPanel
        onClose={onClose}
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        showCollapseToggle
        className={`sidebar sidebar--desktop${collapsed ? " sidebar--collapsed" : ""}`}
      />
    </>
  );
}
