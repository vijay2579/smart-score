import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";

export default function Dashboard() {
  const navigate = useNavigate();
  const { student, signOut } = useAuth();

  async function handleSignOut() {
    await signOut();
    navigate(ROUTES.signIn, { replace: true });
  }

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <div>
          <Link className="dashboard-brand" to={ROUTES.dashboard}>
            <h1>Smart Score</h1>
          </Link>
          <p>Welcome, {student?.full_name || student?.username}</p>
        </div>
        <button type="button" className="btn-secondary" onClick={handleSignOut}>
          Sign out
        </button>
      </header>

      <main className="dashboard-main">
        <section className="dashboard-card">
          <h2>Your profile</h2>
          <dl className="profile-list">
            <div>
              <dt>Username</dt>
              <dd>{student?.username ?? "—"}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{student?.email ?? "—"}</dd>
            </div>
            <div>
              <dt>College</dt>
              <dd>{student?.college_name ?? "Not set"}</dd>
            </div>
            <div>
              <dt>Semester</dt>
              <dd>{student?.semester ?? "Not set"}</dd>
            </div>
          </dl>
        </section>
      </main>
    </div>
  );
}
