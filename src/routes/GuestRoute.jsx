import { Navigate, Outlet } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { useAuth } from "../context/AuthContext";
import { ROUTES } from "./paths";

export default function GuestRoute() {
  const { session, loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  if (session) {
    return <Navigate to={ROUTES.dashboard} replace />;
  }

  return <Outlet />;
}
