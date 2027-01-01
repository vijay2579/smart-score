import { useLocation, useNavigate, Outlet } from "react-router-dom";
import { pageKeyForPath } from "../lib/pageAccess";
import { ROUTES } from "./paths";
import { useAuth } from "../context/AuthContext";
import { usePageAccess } from "../context/PageAccessContext";
import AppButton from "../components/core/AppButton";
import Loader from "../components/core/Loader";
import LoadingScreen from "../components/core/LoadingScreen";

function currentNextPath(location) {
  return `${location.pathname}${location.search}${location.hash}`;
}

function PolicyState({ children }) {
  return <div className="flex min-h-full items-center justify-center px-4 py-12">{children}</div>;
}

const PUBLIC_DEFAULT_PAGE_KEYS = new Set([
  "dashboard",
  "mostAppeared",
  "browsePaper",
  "mostTopics",
  "mostKeywords",
  "predicted",
  "predictionAnalysis",
  "syllabusSearch",
  "cgpaCalculator",
]);

export default function StudentPageGuard() {
  const location = useLocation();
  const navigate = useNavigate();
  const { loading: authLoading, user } = useAuth();
  const { policy, loading, error, refetch } = usePageAccess();
  const pageKey = pageKeyForPath(location.pathname);

  if (!pageKey) return <Outlet />;

  if (loading) {
    if (PUBLIC_DEFAULT_PAGE_KEYS.has(pageKey)) {
      return <Outlet />;
    }
    return (
      <PolicyState>
        <Loader label="Checking page access…" />
      </PolicyState>
    );
  }

  if (!policy || error) {
    if (PUBLIC_DEFAULT_PAGE_KEYS.has(pageKey)) {
      return <Outlet />;
    }
    return (
      <PolicyState>
        <div className="max-w-md rounded-2xl border border-rose-100 bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-bold text-slate-900">Page access is temporarily unavailable</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            We could not verify this page&apos;s access requirements. Please try again.
          </p>
          <AppButton type="button" size="sm" className="mt-4" onClick={() => refetch()}>
            Try again
          </AppButton>
        </div>
      </PolicyState>
    );
  }

  // Public pages must not wait for profile completion or authentication to
  // settle. Only a page explicitly marked login-required needs auth state.
  if (!policy[pageKey]) return <Outlet />;

  if (authLoading) return <LoadingScreen />;

  if (!user) {
    const next = encodeURIComponent(currentNextPath(location));
    return (
      <PolicyState>
        <div className="max-w-md rounded-2xl border border-blue-100 bg-white p-6 text-center shadow-sm">
          <h1 className="text-base font-bold text-slate-900">Sign in required</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            An administrator has limited this page to signed-in students. Your place will be restored after sign-in.
          </p>
          <AppButton
            type="button"
            size="sm"
            className="mt-4"
            onClick={() => navigate(`${ROUTES.signIn}?next=${next}`)}
          >
            Sign in to continue
          </AppButton>
        </div>
      </PolicyState>
    );
  }

  return <Outlet />;
}
