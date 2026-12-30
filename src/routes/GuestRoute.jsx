import { Navigate, Outlet, useSearchParams } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../context/AuthContext";
import { consumePostLoginPath, safeNextPath } from "../utils/postLoginPath";
import { ROUTES } from "./paths";

export default function GuestRoute() {
  const { session, loading } = useAuth();
  const [searchParams] = useSearchParams();

  if (loading) {
    return <LoadingScreen />;
  }

  if (session) {
    // Return to where the user came from (e.g. a shared report link);
    // ?next= comes first, then the value kept across OAuth redirects.
    const next = safeNextPath(searchParams.get("next")) || consumePostLoginPath();
    return <Navigate to={next || ROUTES.dashboard} replace />;
  }

  return <Outlet />;
}
