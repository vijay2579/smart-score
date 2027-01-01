import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import GlobalFilterBar from "../components/core/GlobalFilterBar";
import Header from "../components/core/Header";
import Sidebar from "../components/core/Sidebar";
import StudentFooter from "../components/core/StudentFooter";
import AppRatingPrompt from "../components/core/AppRatingPrompt";
import DonateWidget from "../components/core/DonateWidget";
import StudentPaperContributionWidget from "../components/core/StudentPaperContributionWidget";
import useAppRatingPrompt from "../hooks/useAppRatingPrompt";
import useActivityTracker from "../hooks/useActivityTracker";
import useSidebarCollapsed from "../hooks/useSidebarCollapsed";
import { useAuth } from "../context/AuthContext";
import { useOnboardingTour } from "../context/OnboardingTourContext";
import { isDetailsComplete } from "../lib/auth";
import { clearPendingTour, hasCompletedTour } from "../lib/onboardingTour";
import { ROUTES } from "../routes/paths";
import { normalizeStudentPathname, showsGlobalFilterBar } from "../utils/filterBarRoutes";
import "../styles/core/AppLayout.scss";
import "../styles/core/PageActionFooter.scss";
import "../styles/core/StudentMobileType.scss";
import "../styles/core/StudentDesign.scss";

// Shared application shell: public student pages use the same navigation,
// while account-only widgets remain absent until a real user session exists.
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { collapsed: sidebarCollapsed, toggleCollapsed: toggleSidebarCollapsed } = useSidebarCollapsed();
  const { pathname: locationPathname, state: locationState } = useLocation();
  const pathname = normalizeStudentPathname(locationPathname);
  const navigate = useNavigate();
  const { user, profile, loading } = useAuth();
  const { startTour, active, registerSidebarOpener } = useOnboardingTour();
  const showFilterBar = showsGlobalFilterBar(pathname);
  const isPageFooterRoute =
    pathname === ROUTES.details ||
    pathname === ROUTES.predictionAnalysis ||
    pathname === ROUTES.syllabusSearch;
  const isAdminRoute = pathname.startsWith("/admin");
  const profileComplete = isDetailsComplete(profile);
  const { visible: ratingPromptVisible, dismiss: dismissRatingPrompt, closeAfterSubmit: closeRatingAfterSubmit } =
    useAppRatingPrompt();
  useActivityTracker(user?.id ?? null);

  useEffect(() => {
    registerSidebarOpener(() => setSidebarOpen(true));
  }, [registerSidebarOpener]);

  useEffect(() => {
    if (loading || active || !user?.id || !profileComplete) return;
    if (pathname !== ROUTES.dashboard) return;

    if (hasCompletedTour(user.id)) {
      clearPendingTour();
      return;
    }

    const timer = window.setTimeout(() => {
      startTour();
      clearPendingTour();
      if (locationState?.startTour) {
        navigate(pathname, { replace: true, state: null });
      }
    }, 500);

    return () => window.clearTimeout(timer);
  }, [
    loading,
    active,
    user?.id,
    profileComplete,
    pathname,
    locationState?.startTour,
    startTour,
    navigate,
  ]);

  return (
    <div className={`app-layout flex flex-col bg-slate-50${isAdminRoute ? "" : " app-layout--student"}`}>
      <Header onToggleSidebar={() => setSidebarOpen((open) => !open)} showSearch={!isAdminRoute} />
      <div className="app-layout__body relative flex min-h-0 min-w-0 flex-1">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
        <main
          className={`app-layout__main flex min-h-0 min-w-0 flex-1 flex-col${
            isAdminRoute ? "" : " app-student-surface"
          }`}
        >
          {showFilterBar && <GlobalFilterBar />}
          <div
            className={`app-layout__scroll min-h-0 min-w-0 flex-1${
              isPageFooterRoute ? " app-layout__scroll--page-footer" : ""
            }`}
            role="region"
            aria-label="Page content"
            tabIndex={0}
          >
            <Outlet />
            {!isAdminRoute && !isPageFooterRoute && pathname !== ROUTES.dashboard ? (
              <StudentFooter />
            ) : null}
          </div>
        </main>
      </div>
      {user ? (
        <AppRatingPrompt
          open={ratingPromptVisible}
          onDismiss={dismissRatingPrompt}
          onRated={closeRatingAfterSubmit}
        />
      ) : null}
      {user && !isAdminRoute ? <StudentPaperContributionWidget /> : null}
      {user ? <DonateWidget /> : null}
    </div>
  );
}
