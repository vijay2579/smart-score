import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { supabase } from "../utils/supabase";
import {
  ensureAppUserProfile,
  saveStudentDetails,
  signInWithGoogle,
  signOut,
} from "../lib/auth";
import { fetchLecturerAccount, saveLecturerDetails } from "../lib/lecturerAccount";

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
  const [lecturer, setLecturer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function loadProfile(user) {
    try {
      const nextProfile = await ensureAppUserProfile(user);
      setProfile(nextProfile);
    } catch (err) {
      setError(err.message);
      setProfile(null);
      setLecturer(null);
      return;
    }

    // Lecturer data is optional — never block student sign-in if tables are missing.
    const nextLecturer = await fetchLecturerAccount(user.id);
    setLecturer(nextLecturer);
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
        setLecturer(null);
      }

      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const value = useMemo(
    () => ({
      session,
      profile,
      lecturer,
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
        setLecturer(null);
      },
      saveStudentDetails: async (payload) => {
        setError(null);
        const nextProfile = await saveStudentDetails(payload);
        flushSync(() => {
          setProfile(nextProfile);
        });
        return nextProfile;
      },
      saveLecturerDetails: async (payload) => {
        setError(null);
        const nextLecturer = await saveLecturerDetails(payload);
        flushSync(() => {
          setLecturer(nextLecturer);
        });
        return nextLecturer;
      },
    }),
    [session, profile, lecturer, loading, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
