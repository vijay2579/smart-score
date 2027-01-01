import { useLayoutEffect, useRef, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { useSelectedSubject } from "../../context/SelectedSubjectContext";
import { ROUTES, PAST_PAPERS_NAV_LABEL, AI_INSIGHTS_NAV_LABEL } from "../../routes/paths";
import { buildSubjectDeepLink } from "../../utils/publicVtuBrowse";
import "../../styles/core/Sidebar.scss";
import {
  ADMIN_NAV_SECTIONS,
  AI_INSIGHT_NAV_ITEMS,
  AI_INSIGHT_PATHS,
  BookOpenIcon,
  CGPA_CALCULATOR_NAV_ITEM,
  GlobeIcon,
  OVERVIEW_NAV_ITEM,
  PAST_PAPER_NAV_ITEMS,
  PAST_PAPER_PATHS,
  PROFILE_NAV_ITEM,
  SUBSCRIPTIONS_NAV_ITEM,
  VTU_RESULTS_NAV_ITEM,
} from "../../config/sidebarNav";
import {
  CollapseToggleIcon,
  LogoutIcon,
  SidebarSectionChevron,
} from "../icons/sidebar";
import { syncExpandedSidebarWidthCssVar } from "../../utils/sidebarWidth";

const STUDY_SELECTION_ROUTES = new Set([
  ROUTES.mostAppeared,
  ROUTES.mostTopics,
  ROUTES.mostKeywords,
  ROUTES.browsePaper,
  ROUTES.bookmarks,
  ROUTES.predicted,
  ROUTES.syllabusSearch,
  ROUTES.predictionAnalysis,
]);

function SidebarNavLink({
  to,
  icon: Icon,
  label,
  trailingIcon: TrailingIcon = null,
  nested = false,
  admin = false,
  onClose,
  collapsed,
  dataTour,
  end = false,
  resetNavigationState = false,
}) {
  const navigate = useNavigate();
  const { branchId, semester, subject } = useSelectedSubject();
  const resolvedTo =
    !admin && STUDY_SELECTION_ROUTES.has(to) && (branchId || semester != null || subject?.id)
      ? buildSubjectDeepLink(to, { branchId, semester, subjectId: subject?.id })
      : to;
  return (
    <NavLink
      to={resolvedTo}
      end={end}
      onClick={(event) => {
        onClose?.();
        if (resetNavigationState) {
          event.preventDefault();
          navigate(resolvedTo, { state: null });
        }
      }}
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
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="sidebar__text">{label}</span>
      {!collapsed && TrailingIcon ? (
        <TrailingIcon className="sidebar-link__trailing-featured" aria-hidden="true" />
      ) : null}
    </NavLink>
  );
}

// Rough size of the collapsed flyout so it can be nudged up before it
// would otherwise overflow the bottom of the viewport (see below).
const FLYOUT_TITLE_HEIGHT = 28;
const FLYOUT_ITEM_HEIGHT = 38;
const FLYOUT_PADDING = 10;

function NavSection({ id, label, icon: Icon, items, open, onToggle, onClose, collapsed, admin = false }) {
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [flyoutPosition, setFlyoutPosition] = useState(null);
  const anchorRef = useRef(null);
  const closeTimer = useRef(null);

  function showFlyout() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setFlyoutOpen(true);
  }

  function hideFlyout() {
    closeTimer.current = setTimeout(() => setFlyoutOpen(false), 120);
  }

  // Positioned in a portal with fixed viewport coordinates (like
  // HoverPopover) rather than absolute-inside-the-sidebar — the sidebar
  // sits inside AppLayout's `overflow-hidden` sidebar+content row, which
  // was clipping this flyout whenever it spilled out to the right of a
  // collapsed sidebar.
  useLayoutEffect(() => {
    if (!collapsed || !flyoutOpen) return undefined;

    function updatePosition() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;

      const estimatedHeight = FLYOUT_PADDING + FLYOUT_TITLE_HEIGHT + items.length * FLYOUT_ITEM_HEIGHT;
      const top = Math.max(8, Math.min(rect.top, window.innerHeight - estimatedHeight - 8));
      setFlyoutPosition({ top, left: rect.right + 6 });
    }

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [collapsed, flyoutOpen, items.length]);

  function handleFlyoutLinkClose() {
    setFlyoutOpen(false);
    onClose?.();
  }

  return (
    <div
      ref={anchorRef}
      className={`sidebar-section${collapsed ? " sidebar-section--collapsed" : ""}`}
      data-tour={`sidebar-${id}`}
      onMouseEnter={collapsed ? showFlyout : undefined}
      onMouseLeave={collapsed ? hideFlyout : undefined}
      onFocus={collapsed ? showFlyout : undefined}
      onBlur={collapsed ? hideFlyout : undefined}
    >
      <button
        type="button"
        className={`sidebar-section__toggle${open && !collapsed ? " sidebar-section__toggle--open" : ""}${admin ? " sidebar-section__toggle--admin" : ""}`}
        onClick={() => {
          if (collapsed) {
            setFlyoutOpen((current) => !current);
          } else {
            setFlyoutOpen(false);
            onToggle(id);
          }
        }}
        aria-expanded={collapsed ? flyoutOpen : open}
        aria-controls={`sidebar-section-${id}`}
        title={collapsed ? label : undefined}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="sidebar__text sidebar-section__label">{label}</span>
        {!collapsed && <SidebarSectionChevron open={open} />}
      </button>

      {!collapsed && open && (
        <div id={`sidebar-section-${id}`} className="sidebar-section__items">
          {items.length === 0 ? (
            <p className="sidebar-section__empty">Coming soon</p>
          ) : (
            items.map(({ to, label: itemLabel, icon: ItemIcon, trailingIcon, dataTour: itemDataTour, resetNavigationState }) => (
              <SidebarNavLink
                key={to}
                to={to}
                icon={ItemIcon}
                label={itemLabel}
                trailingIcon={trailingIcon}
                nested
                admin={admin}
                onClose={onClose}
                collapsed={collapsed}
                dataTour={itemDataTour}
                resetNavigationState={resetNavigationState}
              />
            ))
          )}
        </div>
      )}

      {collapsed &&
        items.length > 0 &&
        flyoutOpen &&
        flyoutPosition &&
        createPortal(
          <div
            className={`sidebar-section__flyout sidebar-section__flyout--portal${admin ? " sidebar-section__flyout--admin" : ""}`}
            role="menu"
            aria-label={label}
            style={{ top: flyoutPosition.top, left: flyoutPosition.left }}
            onMouseEnter={showFlyout}
            onMouseLeave={hideFlyout}
          >
            <p className="sidebar-section__flyout-title">{label}</p>
            {items.map(({ to, label: itemLabel, icon: ItemIcon, trailingIcon, dataTour: itemDataTour, resetNavigationState }) => (
              <SidebarNavLink
                key={to}
                to={to}
                icon={ItemIcon}
                label={itemLabel}
                trailingIcon={trailingIcon}
                nested
                admin={admin}
                onClose={handleFlyoutLinkClose}
                collapsed={collapsed}
                dataTour={itemDataTour}
                resetNavigationState={resetNavigationState}
              />
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}

// A left-hand app-shell navigation rail, modeled after GitHub's settings
// sidebar: a slim vertical list of links with a soft highlighted +
// left-accented active state, plus an account/sign-out footer. Slides
// in as an overlay on small screens (controlled by `isOpen`), and sits
// statically next to the content on md+ screens.
function SidebarPanel({
  className,
  onClose,
  collapsed = false,
  onToggleCollapse,
  showCollapseToggle = false,
  ...rest
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user, profile, signOut } = useAuth();
  // Page visibility is separate from paid actions and personal-record access.
  const showSubscriptions = !profile?.is_admin;
  const [openSections, setOpenSections] = useState({
    "ai-insights": true,
    "past-papers": true,
    "admin-commerce": true,
    "admin-content": true,
    "admin-people": true,
  });

  useLayoutEffect(() => {
    syncExpandedSidebarWidthCssVar({
      includeAdmin: Boolean(profile?.is_admin),
    });
  }, [profile?.is_admin]);

  function toggleSection(id) {
    setOpenSections((current) => ({ ...current, [id]: !current[id] }));
  }

  function sectionIsOpen(id) {
    if (id === "ai-insights" && AI_INSIGHT_PATHS.includes(pathname)) return true;
    if (id === "past-papers" && PAST_PAPER_PATHS.includes(pathname)) return true;
    const adminSection = ADMIN_NAV_SECTIONS.find((section) => section.id === id);
    if (adminSection?.items.some((item) => item.to === pathname)) return true;
    return Boolean(openSections[id]);
  }

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.dashboard, { replace: true });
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

      <nav className="sidebar__nav flex-1 space-y-0.5 overflow-y-auto overflow-x-clip px-2.5 pb-3">
        <SidebarNavLink
          to={OVERVIEW_NAV_ITEM.to}
          icon={OVERVIEW_NAV_ITEM.icon}
          label={OVERVIEW_NAV_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
          end
          dataTour="sidebar-overview"
        />
        {showSubscriptions ? (
          <SidebarNavLink
            to={SUBSCRIPTIONS_NAV_ITEM.to}
            icon={SUBSCRIPTIONS_NAV_ITEM.icon}
            label={SUBSCRIPTIONS_NAV_ITEM.label}
            onClose={onClose}
            collapsed={collapsed}
            dataTour="sidebar-subscriptions"
          />
        ) : null}
        <SidebarNavLink
          to={VTU_RESULTS_NAV_ITEM.to}
          icon={VTU_RESULTS_NAV_ITEM.icon}
          label={VTU_RESULTS_NAV_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
          dataTour="sidebar-vtu-results"
        />
        <SidebarNavLink
          to={CGPA_CALCULATOR_NAV_ITEM.to}
          icon={CGPA_CALCULATOR_NAV_ITEM.icon}
          label={CGPA_CALCULATOR_NAV_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
          dataTour="sidebar-cgpa-calculator"
        />
        <SidebarNavLink
          to={PROFILE_NAV_ITEM.to}
          icon={PROFILE_NAV_ITEM.icon}
          label={PROFILE_NAV_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
        />

        <NavSection
          id="ai-insights"
          label={AI_INSIGHTS_NAV_LABEL}
          icon={BookOpenIcon}
          items={AI_INSIGHT_NAV_ITEMS}
          open={sectionIsOpen("ai-insights")}
          onToggle={toggleSection}
          onClose={onClose}
          collapsed={collapsed}
        />

        <NavSection
          id="past-papers"
          label={PAST_PAPERS_NAV_LABEL}
          icon={GlobeIcon}
          items={PAST_PAPER_NAV_ITEMS}
          open={sectionIsOpen("past-papers")}
          onToggle={toggleSection}
          onClose={onClose}
          collapsed={collapsed}
        />

        {profile?.is_admin && (
          <div className="sidebar__admin-divider">
            {!collapsed && <p className="sidebar__section-label">Admin</p>}
            <div className="mt-1.5 space-y-0.5">
              {ADMIN_NAV_SECTIONS.map((section) => (
                <NavSection
                  key={section.id}
                  id={section.id}
                  label={section.label}
                  icon={section.icon}
                  items={section.items}
                  open={sectionIsOpen(section.id)}
                  onToggle={toggleSection}
                  onClose={onClose}
                  collapsed={collapsed}
                  admin
                />
              ))}
            </div>
          </div>
        )}
      </nav>

      <div className="sidebar__footer">
        {user?.email && !collapsed ? (
          <p className="sidebar__email" title={user.email}>
            {user.email}
          </p>
        ) : null}
        {user ? (
          <button
            type="button"
            onClick={handleSignOut}
            className="sidebar-signout"
            title={collapsed ? "Sign out" : undefined}
          >
            <LogoutIcon className="sidebar-signout__icon" aria-hidden="true" />
            <span className="sidebar__text">Sign out</span>
          </button>
        ) : (
          <NavLink
            to={ROUTES.signIn}
            onClick={onClose}
            className="sidebar-link"
            title={collapsed ? "Sign in" : undefined}
          >
            <LogoutIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sidebar__text">Sign in</span>
          </NavLink>
        )}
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
