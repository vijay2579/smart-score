import { Outlet } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";
import { useAuth } from "../context/AuthContext";

// Deliberately not a redirect to sign-in / dashboard: every /admin/*
// route is guarded here AND hidden from non-admins in the sidebar, so a
// non-admin ending up here is most likely someone who guessed the URL
// rather than a broken auth state — a plain access-denied message is
// clearer than bouncing them elsewhere.
export default function RequireAdmin() {
  const { profile, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!profile?.is_admin) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className={EMPTY_STATE}>
          <p className="font-semibold text-slate-700">Access denied</p>
          <p className="mt-1">You don't have permission to view this page.</p>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
