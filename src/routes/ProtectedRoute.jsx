import { Navigate, Outlet, useLocation } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../context/AuthContext";
import { protectedRouteSignInPath } from "./routePolicy";

export default function ProtectedRoute() {
  const { session, loading } = useAuth();
  const { pathname } = useLocation();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!session) {
    const signInPath = protectedRouteSignInPath(pathname);
    const destination = pathname ? `${signInPath}?next=${encodeURIComponent(pathname)}` : signInPath;
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}
