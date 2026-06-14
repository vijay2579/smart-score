import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ROUTES } from "../routes/paths";

export default function SignupForm() {
  const navigate = useNavigate();
  const { signUp, signInWithGoogle, error, clearError } = useAuth();
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    clearError();
    setLocalError("");
    setSuccessMessage("");
    setSubmitting(true);

    try {
      const data = await signUp({
        username,
        email,
        password,
        fullName,
      });

      if (data.session) {
        navigate(ROUTES.dashboard, { replace: true });
        return;
      }

      setSuccessMessage(
        "Account created. Check your email to confirm, then sign in.",
      );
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
      <h2>Create your account</h2>
      <p className="auth-subtitle">Start studying smarter with Smart Score</p>

      {displayError && <div className="auth-error">{displayError}</div>}
      {successMessage && <div className="auth-success">{successMessage}</div>}

      <label>
        Full name
        <input
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Jane Doe"
          autoComplete="name"
        />
      </label>

      <label>
        Username
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="jane_doe"
          autoComplete="username"
          pattern="[a-zA-Z0-9_]{3,50}"
          title="3–50 characters: letters, numbers, underscores"
          required
        />
      </label>

      <label>
        Email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="jane@college.edu"
          autoComplete="email"
          required
        />
      </label>

      <label>
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          minLength={6}
          required
        />
      </label>

      <button type="submit" className="btn-primary" disabled={submitting}>
        {submitting ? "Creating account…" : "Sign up"}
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
        Already have an account?{" "}
        <Link className="link-btn" to={ROUTES.signIn}>
          Sign in
        </Link>
      </p>
    </form>
  );
}
