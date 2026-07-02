import { supabase } from "../utils/supabase";

const PROFILE_SELECT = `
  *,
  university:university_id ( id, name, short_name ),
  program:program_id ( id, name, code ),
  branch:branch_id ( id, name, code )
`;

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

export async function fetchAppUserProfile(userId) {
  const { data, error } = await supabase
    .from("app_user")
    .select(PROFILE_SELECT)
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function ensureAppUserProfile(user) {
  const existing = await fetchAppUserProfile(user.id);
  if (existing) return existing;

  const metadata = user.user_metadata ?? {};
  const { data, error } = await supabase
    .from("app_user")
    .insert({
      id: user.id,
      full_name: metadata.full_name ?? null,
    })
    .select(PROFILE_SELECT)
    .single();

  if (error) throw error;
  return data;
}

// A profile is "complete" once the student has picked their University,
// Program, Branch, current semester, and given a phone number.
export function isDetailsComplete(profile) {
  return Boolean(
    profile?.university_id &&
      profile?.program_id &&
      profile?.branch_id &&
      profile?.current_sem &&
      profile?.phone,
  );
}

// Saved once, right after login/signup. The phone number entered here is
// unverified until a future OTP step confirms it, so is_verified is
// always (re)set to false whenever these details are saved.
export async function saveStudentDetails({
  universityId,
  programId,
  branchId,
  currentSem,
  phone,
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const { data, error } = await supabase
    .from("app_user")
    .update({
      university_id: universityId,
      program_id: programId,
      branch_id: branchId,
      current_sem: currentSem,
      phone,
      is_verified: false,
    })
    .eq("id", user.id)
    .select(PROFILE_SELECT)
    .single();

  if (error) throw error;
  return data;
}
