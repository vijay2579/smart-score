import { Link, Outlet } from "react-router-dom";
import { ROUTES } from "../routes/paths";

export default function AuthLayout() {
  return (
    <div className="auth-page">
      <div className="auth-brand">
        <Link to={ROUTES.signIn}>
          <h1>Smart Score</h1>
        </Link>
        <p>Exam prep powered by past paper intelligence</p>
      </div>

      <div className="auth-card">
        <Outlet />
      </div>
    </div>
  );
}
