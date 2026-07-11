import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { supabase } from "../utils/supabase";
import useInactivityLogout, { clearLastActivity } from "../hooks/useInactivityLogout";
import useDeviceSessionGuard from "../hooks/useDeviceSessionGuard";
import { useToast } from "./ToastContext";
import {
  ensureAppUserProfile,
  saveStudentDetails,
  signInWithGoogle,
  signOut,
} from "../lib/auth";

export const AuthContext = createContext(null);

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const { showToast } = useToast();

  async function loadProfile(user) {
    try {
      const nextProfile = await ensureAppUserProfile(user);
      setProfile(nextProfile);
    } catch (err) {
      setError(err.message);
      setProfile(null);
    }
  }

  useEffect(() => {
    let mounted = true;

    async function initSession() {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(data.session);
      if (data.session?.user) {
        await loadProfile(data.session.user);
      }
      setLoading(false);
    }

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      setError(null);

      if (nextSession?.user) {
        await loadProfile(nextSession.user);
      } else {
        setProfile(null);
        // Covers every sign-out path (manual, inactivity, token expiry) —
        // so the next sign-in starts with a clean slate instead of
        // immediately re-tripping the idle check against a stale value.
        clearLastActivity();
      }

      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleInactivityTimeout = useCallback(async () => {
    await signOut();
    setProfile(null);
    showToast("You were signed out after 8 hours of inactivity — please sign in again.", {
      type: "error",
      duration: 6000,
    });
  }, [showToast]);

  // Only re-arms when a session actually starts/ends, not on every token
  // refresh (see useInactivityLogout's isActive contract).
  useInactivityLogout(Boolean(session), handleInactivityTimeout);

  const handleDeviceBlocked = useCallback(async () => {
    await signOut();
    setProfile(null);
    showToast(
      "This account already has 2 devices signed in. Sign out from one of them first, or contact support.",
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

  // Max 2 devices per account, one active session at a time — see
  // useDeviceSessionGuard + register_device()/check_device_session() in
  // 02_permissions.sql for the enforcement itself.
  useDeviceSessionGuard(Boolean(session), { onBlocked: handleDeviceBlocked, onKicked: handleDeviceKicked });

  const value = useMemo(
    () => ({
      session,
      profile,
      user: session?.user ?? null,
      loading,
      error,
      clearError: () => setError(null),
      signInWithGoogle: async () => {
        setError(null);
        await signInWithGoogle();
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
