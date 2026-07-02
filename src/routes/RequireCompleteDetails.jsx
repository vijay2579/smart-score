import { Navigate, Outlet } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../hooks/useAuth";
import { isDetailsComplete } from "../lib/auth";
import { ROUTES } from "./paths";

export default function RequireCompleteDetails() {
  const { profile, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!isDetailsComplete(profile)) {
    return <Navigate to={ROUTES.details} replace />;
  }

  return <Outlet />;
}
