import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";
import { BTN_SECONDARY } from "../styles/ui";
import "../styles/component/Dashboard.scss";

export default function Dashboard() {
  const navigate = useNavigate();
  const { signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.signIn, { replace: true });
  }

  return (
    <div className="dashboard-screen flex min-h-screen flex-col items-center justify-center gap-6">
      <h1 className="text-3xl font-bold text-blue-700">Dashboard</h1>
      <button type="button" className={BTN_SECONDARY} onClick={handleSignOut}>
        Sign out
      </button>
    </div>
  );
}
