import { supabase } from "../utils/supabase";

export async function resolveLoginEmail(identifier) {
  const { data, error } = await supabase.rpc("get_login_email", {
    login_identifier: identifier.trim(),
  });

  if (error) throw error;
  return data;
}

export async function signInWithPassword(identifier, password) {
  const email = await resolveLoginEmail(identifier);

  if (!email) {
    throw new Error("Invalid username/email or password.");
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) throw error;
  return data;
}

export async function signUp({ username, email, password, fullName }) {
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim().toLowerCase();

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      data: {
        full_name: fullName?.trim() || null,
        username: normalizedUsername,
      },
    },
  });

  if (error) throw error;
  return data;
}

export async function signInWithGoogle() {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/dashboard`,
    },
  });

  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchStudentProfile(userId) {
  const { data, error } = await supabase
    .from("students")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function ensureStudentProfile(user, overrides = {}) {
  const existing = await fetchStudentProfile(user.id);
  if (existing) return existing;

  const metadata = user.user_metadata ?? {};
  const email = overrides.email ?? user.email;
  const fullName =
    overrides.fullName ?? metadata.full_name ?? metadata.name ?? null;

  let username =
    overrides.username ?? metadata.username ?? null;

  if (!username && email) {
    username = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "_");
  }

  const { data, error } = await supabase
    .from("students")
    .insert({
      user_id: user.id,
      username,
      email,
      full_name: fullName,
    })
    .select()
    .single();

  if (error?.code === "23505" && username) {
    const retryUsername = `${username.slice(0, 45)}_${crypto.randomUUID().slice(0, 6)}`;
    const { data: retryData, error: retryError } = await supabase
      .from("students")
      .insert({
        user_id: user.id,
        username: retryUsername,
        email,
        full_name: fullName,
      })
      .select()
      .single();

    if (retryError) throw retryError;
    return retryData;
  }

  if (error) throw error;
  return data;
}
