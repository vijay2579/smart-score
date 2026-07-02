import { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { BANNER_ERROR, BTN_GOOGLE } from "../styles/ui";
import "../styles/component/LoginForm.scss";

export default function LoginForm() {
  const { signInWithGoogle, error, clearError } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");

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
    <div className="login-form space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
        <p className="mt-1 text-sm text-slate-500">
          Sign in with Google to unlock your personalized exam prep.
        </p>
      </div>

      {displayError && <div className={BANNER_ERROR}>{displayError}</div>}

      <button
        type="button"
        className={BTN_GOOGLE}
        onClick={handleGoogleSignIn}
        disabled={submitting}
      >
        {submitting ? "Signing in…" : "Continue with Google"}
      </button>
    </div>
  );
}
