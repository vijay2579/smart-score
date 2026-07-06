import { Outlet } from "react-router-dom";
import LoadingScreen from "../components/core/LoadingScreen";
import { EMPTY_STATE, PAGE_CONTAINER } from "../styles/ui";
import { useAuth } from "../context/AuthContext";
import { useLecturerSettings } from "../context/LecturerSettingsContext";
import { hasLecturerAccount, isLecturerOnboardingComplete } from "../lib/lecturerAccount";

export default function RequireLecturer() {
  const { lecturer, loading } = useAuth();
  const { lecturerAnswersEnabled, isLoading: settingsLoading } = useLecturerSettings();

  if (loading || settingsLoading) {
    return <LoadingScreen />;
  }

  if (!lecturerAnswersEnabled) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className={EMPTY_STATE}>
          <p className="font-semibold text-slate-700">Lecturer answers are disabled</p>
          <p className="mt-1">This feature is turned off by an administrator.</p>
        </div>
      </div>
    );
  }

  if (!hasLecturerAccount(lecturer) || !isLecturerOnboardingComplete(lecturer)) {
    return (
      <div className={PAGE_CONTAINER}>
        <div className={EMPTY_STATE}>
          <p className="font-semibold text-slate-700">Lecturer profile required</p>
          <p className="mt-1">Complete lecturer onboarding from My details first.</p>
        </div>
      </div>
    );
  }

  return <Outlet />;
}
