import { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { useAuth } from "../../context/AuthContext";
import { useUpgradeModal } from "../../context/UpgradeModalContext";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import { ROUTES, PAST_PAPERS_NAV_LABEL, AI_INSIGHTS_NAV_LABEL } from "../../routes/paths";
import LegalLinkButton from "../legal/LegalLinkButton";
import "../../styles/core/Sidebar.scss";
import {
  ADMIN_NAV_ITEMS,
  AI_INSIGHT_NAV_ITEMS,
  AI_INSIGHT_PATHS,
  BookOpenIcon,
  GlobeIcon,
  OVERVIEW_NAV_ITEM,
  PAST_PAPER_NAV_ITEMS,
  PAST_PAPER_PATHS,
  SUBSCRIPTIONS_NAV_ITEM,
} from "../../config/sidebarNav";
import {
  CollapseToggleIcon,
  LogoutIcon,
  SidebarSectionChevron,
  UpgradeIcon,
} from "../icons/sidebar";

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
        {!collapsed && <SidebarSectionChevron open={open} />}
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
  const { paymentsEnabled } = usePaywallSettings();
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
          to={OVERVIEW_NAV_ITEM.to}
          icon={OVERVIEW_NAV_ITEM.icon}
          label={OVERVIEW_NAV_ITEM.label}
          onClose={onClose}
          collapsed={collapsed}
          dataTour="sidebar-overview"
        />

        {!profile?.is_admin && paymentsEnabled && (
          <SidebarNavLink
            to={SUBSCRIPTIONS_NAV_ITEM.to}
            icon={SUBSCRIPTIONS_NAV_ITEM.icon}
            label={SUBSCRIPTIONS_NAV_ITEM.label}
            onClose={onClose}
            collapsed={collapsed}
            dataTour="sidebar-subscriptions"
          />
        )}

        <NavSection
          id="ai-insights"
          label={AI_INSIGHTS_NAV_LABEL}
          icon={BookOpenIcon}
          items={AI_INSIGHT_NAV_ITEMS}
          open={openSections.aiInsights}
          onToggle={toggleSection}
          onClose={onClose}
          collapsed={collapsed}
        />

        <NavSection
          id="past-papers"
          label={PAST_PAPERS_NAV_LABEL}
          icon={GlobeIcon}
          items={PAST_PAPER_NAV_ITEMS}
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

      {!profile?.is_admin && paymentsEnabled && (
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
        {!collapsed && (
          <nav className="sidebar__legal-links" aria-label="Legal pages">
            <LegalLinkButton doc="privacy">Privacy</LegalLinkButton>
            <LegalLinkButton doc="terms">Terms</LegalLinkButton>
            <LegalLinkButton doc="refund">Refunds</LegalLinkButton>
          </nav>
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
