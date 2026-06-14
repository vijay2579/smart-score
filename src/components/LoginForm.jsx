import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";

export default function LoginForm() {
  const navigate = useNavigate();
  const { signIn, signInWithGoogle, error, clearError } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setLocalError("");
    setSubmitting(true);

    try {
      await signIn(identifier, password);
      navigate(ROUTES.dashboard, { replace: true });
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    clearError();
    setLocalError("");
    setSubmitting(true);

    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err.message);
      setSubmitting(false);
    }
  }

  const displayError = localError || error;

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2>Welcome back</h2>
      <p className="auth-subtitle">Sign in to continue to Smart Score</p>

      {displayError && <div className="auth-error">{displayError}</div>}

      <label>
        Username or email
        <input
          type="text"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          placeholder="jane_doe or jane@college.edu"
          autoComplete="username"
          required
        />
      </label>

      <label>
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>

      <button type="submit" className="btn-primary" disabled={submitting}>
        {submitting ? "Signing in…" : "Sign in"}
      </button>

      <div className="auth-divider">
        <span>or</span>
      </div>

      <button
        type="button"
        className="btn-google"
        onClick={handleGoogleSignIn}
        disabled={submitting}
      >
        Continue with Google
      </button>

      <p className="auth-switch">
        New here?{" "}
        <Link className="link-btn" to={ROUTES.signUp}>
          Create an account
        </Link>
      </p>
    </form>
  );
}
