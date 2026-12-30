import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useDispatch } from "react-redux";
import { supabase } from "../utils/supabase";
import { setReadSession } from "../utils/readSession";
import { contentApi } from "../store/contentApi";
import useInactivityLogout, { clearLastActivity } from "../hooks/useInactivityLogout";
import useDeviceSessionGuard from "../hooks/useDeviceSessionGuard";
import { useToast } from "./ToastContext";
import {
  ensureAppUserProfile,
  saveStudentDetails,
  signInWithGoogle,
  signInWithPassword,
  signOut,
} from "../lib/auth";

import { SECURITY_DEFAULTS } from "../config/securityDefaults";
import {
  clearTrustedSignInIntent,
  consumeTrustedSignInIntent,
  forgetTrustedDevice,
  getSessionIdlePolicy,
  rememberTrustedDevice,
} from "../utils/trustedDevice";

const AuthContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components -- Context hooks share their provider module throughout this app.
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [error, setError] = useState(null);
  const { showToast } = useToast();
  const activeUserIdRef = useRef(undefined);
  const sessionUserRef = useRef(null);
  const toastRef = useRef(showToast);

  const dispatch = useDispatch();
  const readUserIdRef = useRef(null);
  useLayoutEffect(() => {
    sessionUserRef.current = session?.user ?? null;
    toastRef.current = showToast;
    setReadSession(session);
    const userId = session?.user?.id ?? null;
    if (readUserIdRef.current !== userId) {
      // Never display the prior account's private cache or full paid preview.
      dispatch(contentApi.util.resetApiState());
      readUserIdRef.current = userId;
    }
  }, [session, dispatch, showToast]);

  const loading = !sessionReady || (Boolean(session?.user) && !profileReady);

  useEffect(() => {
    let mounted = true;

    async function initSession() {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (!mounted) return;
        if (sessionError) throw sessionError;
        setSession(data.session);
      } catch (err) {
        if (mounted) setError(err.message);
      } finally {
        if (mounted) setSessionReady(true);
      }
    }

    initSession();

    // Keep this callback synchronous — awaiting Supabase queries here
    // deadlocks with token refresh when the tab regains focus, leaving
    // the app stuck on the loading screen until a manual refresh.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;

      const nextUserId = nextSession?.user?.id ?? null;
      if (_event === "SIGNED_OUT") {
        forgetTrustedDevice(activeUserIdRef.current ?? readUserIdRef.current);
        clearTrustedSignInIntent();
      }
      if (nextUserId !== activeUserIdRef.current) {
        activeUserIdRef.current = nextUserId;

        if (!nextUserId) {
          setProfile(null);
          setProfileReady(true);
          clearLastActivity();
        } else {
          // New sign-in or account switch — wait for profile fetch.
          setProfile(null);
          setProfileReady(false);
        }
      }

      setSession(nextSession);
      setError(null);
      setSessionReady(true);
    });

    async function resumeAuth() {
      if (!mounted || document.visibilityState !== "visible") return;
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted) return;
        setSession(data.session);
      } catch {
        // Transient network failures on wake — don't block the UI.
      } finally {
        if (mounted) setSessionReady(true);
      }
    }

    function handlePageShow(event) {
      if (event.persisted) resumeAuth();
    }

    document.addEventListener("visibilitychange", resumeAuth);
    window.addEventListener("pageshow", handlePageShow);

    return () => {
      mounted = false;
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", resumeAuth);
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  useEffect(() => {
    const user = sessionUserRef.current;
    if (!user) return undefined;

    let cancelled = false;

    (async () => {
      try {
        const nextProfile = await ensureAppUserProfile(user);
        if (cancelled) return;
        const trustIntent = consumeTrustedSignInIntent();
        if (trustIntent !== null) {
          // Consent is inert until the actual account and server profile resolve.
          clearLastActivity();
          if (
            trustIntent && user.email_confirmed_at &&
            nextProfile?.id === user.id && nextProfile.is_admin === true
          ) {
            if (!rememberTrustedDevice(user.id)) {
              forgetTrustedDevice(user.id);
              toastRef.current("Signed in, but this browser couldn't remember your device. The normal 8-hour inactivity limit applies.", {
                type: "error", duration: 8000,
              });
            }
          } else {
            forgetTrustedDevice(user.id);
          }
        }
        setProfile(nextProfile);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        clearTrustedSignInIntent();
        setError(err.message);
        setProfile(null);
      } finally {
        if (!cancelled) setProfileReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id]);

  const handleInactivityTimeout = useCallback(async (reason) => {
    await signOut();
    setProfile(null);
    showToast(reason === "trusted-expired"
      ? "Your 30-day trusted-device sign-in has expired — please sign in again."
      : "You were signed out after 8 hours of inactivity — please sign in again.", {
      type: "error",
      duration: 6000,
    });
  }, [showToast]);

  const idlePolicy = useMemo(() => getSessionIdlePolicy({
    userId: session?.user?.id,
    profile: session?.user?.email_confirmed_at ? profile : null,
  }), [session?.user?.id, session?.user?.email_confirmed_at, profile]);

  // Resolve the server profile before deciding normal versus trusted expiry.
  // Token refresh does not renew the grant or re-arm an unchanged policy.
  useInactivityLogout(Boolean(session) && profileReady, handleInactivityTimeout, idlePolicy);

  const handleDeviceBlocked = useCallback(async (maxDevices = SECURITY_DEFAULTS.maxRegisteredDevices) => {
    await signOut();
    setProfile(null);
    showToast(
      `This account already has ${maxDevices} registered devices. Sign out from one of them first, or contact support.`,
      { type: "error", duration: 8000 },
    );
  }, [showToast]);

  const handleDeviceKicked = useCallback(async () => {
    await signOut();
    setProfile(null);
    showToast("You were signed out because this account was signed in from another device.", {
      type: "error",
      duration: 8000,
    });
  }, [showToast]);

  // Max registered devices per account (admin-configurable, default 5),
  // one active session at a time — see useDeviceSessionGuard +
  // register_device()/check_device_session() in 02_permissions.sql.
  useDeviceSessionGuard(Boolean(session), { onBlocked: handleDeviceBlocked, onKicked: handleDeviceKicked });

  const value = useMemo(
    () => ({
      session,
      profile,
      user: session?.user ?? null,
      loading,
      error,
      clearError: () => setError(null),
      signInWithGoogle: async (nextPath) => {
        setError(null);
        await signInWithGoogle(nextPath);
      },
      signInWithPassword: async (email, password) => {
        setError(null);
        await signInWithPassword(email, password);
      },
      signOut: async () => {
        setError(null);
        await signOut();
        setProfile(null);
      },
      saveStudentDetails: async (payload) => {
        setError(null);
        const nextProfile = await saveStudentDetails(payload);
        flushSync(() => {
          setProfile(nextProfile);
        });
        return nextProfile;
      },
    }),
    [session, profile, loading, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
