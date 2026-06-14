import { useEffect, useMemo, useState } from "react";
import { supabase } from "../utils/supabase";
import {
  ensureStudentProfile,
  fetchStudentProfile,
  signInWithGoogle,
  signInWithPassword,
  signOut,
  signUp,
} from "../lib/auth";
import { AuthContext } from "../hooks/useAuth";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [student, setStudent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let mounted = true;

    async function initSession() {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;

      setSession(data.session);
      if (data.session?.user) {
        await loadStudent(data.session.user);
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
        await loadStudent(nextSession.user);
      } else {
        setStudent(null);
      }

      setLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function loadStudent(user) {
    try {
      let profile = await fetchStudentProfile(user.id);
      if (!profile) {
        profile = await ensureStudentProfile(user);
      }
      setStudent(profile);
    } catch (err) {
      setError(err.message);
      setStudent(null);
    }
  }

  const value = useMemo(
    () => ({
      session,
      student,
      user: session?.user ?? null,
      loading,
      error,
      clearError: () => setError(null),
      signIn: async (identifier, password) => {
        setError(null);
        const { session: nextSession } = await signInWithPassword(
          identifier,
          password,
        );
        if (nextSession?.user) {
          await loadStudent(nextSession.user);
        }
      },
      signUp: async (payload) => {
        setError(null);
        const data = await signUp(payload);
        if (data.session?.user) {
          await loadStudent(data.session.user);
        }
        return data;
      },
      signInWithGoogle: async () => {
        setError(null);
        await signInWithGoogle();
      },
      signOut: async () => {
        setError(null);
        await signOut();
        setStudent(null);
      },
    }),
    [session, student, loading, error],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
