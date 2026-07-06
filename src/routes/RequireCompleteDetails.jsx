import { Navigate, Outlet } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../context/AuthContext";
import { isAppOnboardingComplete } from "../lib/lecturer/onboarding";
import { ROUTES } from "./paths";

export { isAppOnboardingComplete, isStudentOnboardingComplete } from "../lib/lecturer/onboarding";

export default function RequireCompleteDetails() {
  const { profile, lecturer, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (!isAppOnboardingComplete(profile, lecturer)) {
    return <Navigate to={ROUTES.details} replace />;
  }

  return <Outlet />;
}
