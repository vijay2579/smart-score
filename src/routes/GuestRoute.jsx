import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../context/AuthContext";
import { consumePostLoginPath, safeNextPath } from "../utils/postLoginPath";
import { guestSignInLandingPath } from "./routePolicy";

export default function GuestRoute() {
  const { session, loading } = useAuth();
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();

  if (loading) {
    return <LoadingScreen />;
  }

  if (session) {
    // Return to where the user came from (e.g. a shared report link);
    // ?next= comes first, then the value kept across OAuth redirects.
    const next = safeNextPath(searchParams.get("next")) || consumePostLoginPath();
    return <Navigate to={guestSignInLandingPath(pathname, next)} replace />;
  }

  return <Outlet />;
}
