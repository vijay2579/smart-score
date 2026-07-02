import { supabase } from "../utils/supabase";

const PROFILE_SELECT = `
  *,
  university:university_id ( id, name, short_name ),
  program:program_id ( id, name, code ),
  branch:branch_id ( id, name, code ),
  college:college_id ( id, canonical_name, short_name, city, kea_code )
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

  // Google OAuth typically hands back given_name/family_name alongside
  // full_name — use them as sensible defaults the student can still
  // edit later from the "My details" page.
  const metadata = user.user_metadata ?? {};
  const { data, error } = await supabase
    .from("app_user")
    .insert({
      id: user.id,
      full_name: metadata.full_name ?? null,
      first_name: metadata.given_name ?? null,
      last_name: metadata.family_name ?? null,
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

// Saved from the "My details" page — both on first-time onboarding and
// on any later edit (it's a persistent, revisitable settings page, not
// a one-time gate). The phone number is unverified until a future OTP
// step confirms it, so is_verified is always (re)set to false whenever
// details are saved, in case the phone number changed.
export async function saveStudentDetails({
  firstName,
  lastName,
  collegeId,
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
      first_name: firstName || null,
      last_name: lastName || null,
      college_id: collegeId || null,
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
