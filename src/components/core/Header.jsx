import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import useOutsideClick from "../../hooks/useOutsideClick";
import useSidebarCollapsed from "../../hooks/useSidebarCollapsed";
import { ROUTES, VTU_RESULTS_LABEL } from "../../routes/paths";
import { SIDEBAR_COLLAPSED_WIDTH } from "../../utils/sidebarWidth";
import SmartScoreLogo from "./SmartScoreLogo";
import TakeTourButton from "./TakeTourButton";
import FeedbackWidget from "./FeedbackWidget";
import PaymentQueryWidget from "./PaymentQueryWidget";
import LockedSubjectHint from "./LockedSubjectHint";
import "../../styles/core/Header.scss";
import "../../styles/core/SmartScoreLogo.scss";

function MenuIcon(props) {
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
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function UserIcon(props) {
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
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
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

export default function Header({ onToggleSidebar }) {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const { collapsed: sidebarCollapsed } = useSidebarCollapsed();
  const [menuOpen, setMenuOpen] = useState(false);
  const profileRef = useRef(null);

  const initial = (user?.email?.[0] || "?").toUpperCase();
  const sidebarOffset = sidebarCollapsed
    ? SIDEBAR_COLLAPSED_WIDTH
    : "var(--app-sidebar-expanded-width, 16rem)";

  useOutsideClick(profileRef, () => setMenuOpen(false), { active: menuOpen });

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handleEscape(event) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [menuOpen]);

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
    navigate(ROUTES.signIn, { replace: true });
  }

  function goToProfile() {
    setMenuOpen(false);
    navigate(ROUTES.details);
  }

  return (
    <header
      className="app-header"
      style={{ "--header-sidebar-offset": sidebarOffset }}
    >
      <div className="app-header__rail">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="app-header__menu-btn"
          aria-label="Toggle sidebar"
        >
          <MenuIcon className="h-5 w-5" />
        </button>
        <Link to={ROUTES.dashboard} className="app-header__brand-link" aria-label="Smart Score home">
          <SmartScoreLogo markSize={30} />
        </Link>
      </div>

      <div className="app-header__content">
        <NavLink
          to={ROUTES.vtuResults}
          className={({ isActive }) =>
            `app-btn app-btn--primary app-btn--sm app-header__vtu-btn${
              isActive ? " app-header__vtu-btn--active" : ""
            }`
          }
          data-tour="header-vtu-results"
        >
          {VTU_RESULTS_LABEL}
        </NavLink>

        <div className="app-header__right">
          <LockedSubjectHint
            className="app-header__locked-hint"
            withLabel
            unlockLabel="Unlock Subjects"
            ariaLabel="Unlock subjects"
            dataTour="header-unlock"
          />
          <div className="app-header__profile" ref={profileRef} data-tour="header-profile">
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              className={`app-header__avatar${menuOpen ? " app-header__avatar--open" : ""}`}
              aria-label="Account menu"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              {initial}
            </button>

            {menuOpen && (
              <div className="app-header__menu" role="menu">
                {user?.email && <p className="app-header__menu-email">{user.email}</p>}
                <button type="button" role="menuitem" onClick={goToProfile} className="app-header__menu-item">
                  <UserIcon className="app-header__menu-icon" />
                  Profile
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(ROUTES.vtuResults);
                  }}
                  className="app-header__menu-item"
                >
                  {VTU_RESULTS_LABEL}
                </button>

                {!profile?.is_admin && (
                  <FeedbackWidget variant="menu" onTriggerClick={() => setMenuOpen(false)} />
                )}
                {!profile?.is_admin && (
                  <PaymentQueryWidget variant="menu" onTriggerClick={() => setMenuOpen(false)} />
                )}
                <TakeTourButton variant="menu" onSelect={() => setMenuOpen(false)} />

                <div className="app-header__menu-divider" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={handleSignOut}
                  className="app-header__menu-item app-header__menu-item--danger"
                >
                  <LogoutIcon className="app-header__menu-icon" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
