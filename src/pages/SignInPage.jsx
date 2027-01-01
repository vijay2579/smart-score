import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { safeNextPath, setPostLoginPath } from "../utils/postLoginPath";
import { clearTrustedSignInIntent, setTrustedSignInIntent } from "../utils/trustedDevice";
import Banner from "../components/core/Banner";
import "../styles/component/LoginForm.scss";

// Captured at module load, before supabase-js strips the OAuth callback
// parameters from the URL, so we can tell "came back from Google" apart
// from a fresh visit if no session ends up being created.
const OAUTH_RETURNED = typeof window !== "undefined" && /[?&#](code|error|error_description)=/.test(window.location.search + window.location.hash);

function GoogleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props}>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function SignInPage({ administratorOnly = false }) {
  const { signInWithGoogle, signInWithPassword, error, clearError, session, loading } = useAuth();
  const passwordLoginEnabled = import.meta.env.VITE_ENABLE_PASSWORD_LOGIN === "true";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState("");
  const [trustThisDevice, setTrustThisDevice] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNextPath(searchParams.get("next"));

  useEffect(() => {
    // Keep ?next= across the Google OAuth redirect.
    if (next) setPostLoginPath(next);
  }, [next]);

  async function handleGoogleSignIn() {
    clearError();
    setLocalError("");
    setSubmitting(true);

    try {
      if (administratorOnly && !setTrustedSignInIntent(trustThisDevice)) {
        throw new Error("Device preferences couldn't be saved. Allow browser storage and try again.");
      }
      await signInWithGoogle(next);
    } catch (err) {
      clearTrustedSignInIntent();
      setLocalError(err.message);
      setSubmitting(false);
    }
  }

  async function handlePasswordSignIn(e) {
    e.preventDefault();
    clearError();
    setLocalError("");
    setSubmitting(true);
    try {
      if (administratorOnly && !setTrustedSignInIntent(trustThisDevice)) {
        throw new Error("Device preferences couldn't be saved. Allow browser storage and try again.");
      }
      await signInWithPassword(email.trim(), password);
      if (next) navigate(next, { replace: true });
    } catch (err) {
      clearTrustedSignInIntent();
      setLocalError(err.message);
      setSubmitting(false);
    }
  }

  // Google sent the student back, but no session was created (cancelled,
  // expired link, or storage blocked) — say so instead of silently
  // showing the form again.
  const oauthFailed = OAUTH_RETURNED && !loading && !session && !submitting;
  const oauthError = oauthFailed && !localError && !error
    ? "We couldn't complete your Google sign-in. Please tap \"Continue with Google\" again and allow cookies for this site."
    : "";
  const displayError = localError || error || oauthError;

  return (
    <div className="login-form">
      <p className="mb-4 text-sm leading-relaxed text-slate-600">
        {administratorOnly
          ? "Administrator access only. Student catalog browsing is available without signing in."
          : "Signing in is optional for account-only features. You can browse the VTU catalog without an account."}
      </p>
      <Banner>{displayError}</Banner>

      {administratorOnly && (
        <div className="login-form__trusted-device">
          <label>
            <input
              type="checkbox"
              checked={trustThisDevice}
              onChange={(event) => setTrustThisDevice(event.target.checked)}
              disabled={submitting}
              aria-describedby="trusted-device-hint"
            />
            <span>Stay signed in on this device for 30 days</span>
          </label>
          <p id="trusted-device-hint">
            Only on a private device you trust. Sign-out and security revocation still apply.
          </p>
        </div>
      )}

      <button
        type="button"
        className="login-form__cta"
        onClick={handleGoogleSignIn}
        disabled={submitting}
      >
        <GoogleIcon className="login-form__cta-icon" />
        {submitting ? "Signing in…" : "Continue with Google"}
      </button>

      {passwordLoginEnabled && (
        <form className="login-form__password" onSubmit={handlePasswordSignIn}>
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit" className="login-form__cta" disabled={submitting}>
            Sign in with email
          </button>
        </form>
      )}
    </div>
  );
}
