import { supabase } from "../utils/supabase";
import { ROUTES } from "../routes/paths";

const PROFILE_SELECT = `
  *,
  university:university_id ( id, name, short_name ),
  program:program_id ( id, name, code ),
  branch:branch_id ( id, name, code ),
  college:college_id ( id, canonical_name, short_name, city, kea_code )
`;

// eslint-disable-next-line no-unused-vars
export async function signInWithGoogle(_nextPath) {
  // Keep administrator and optional account sign-in callbacks separate;
  // GuestRoute then forwards to `next` once the session exists.
  const callbackPath = window.location.pathname === ROUTES.adminSignIn
    ? ROUTES.adminSignIn
    : ROUTES.signIn;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}${callbackPath}`,
    },
  });

  if (error) throw error;
  return data;
}

export async function signInWithPassword(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

async function fetchAppUserProfile(userId) {
  const { data, error } = await supabase
    .from("app_user")
    .select(PROFILE_SELECT)
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data;
}

// Supabase fires the auth-state-change listener with the initial
// session at roughly the same time `getSession()` resolves on mount,
// so `ensureAppUserProfile` can easily get called twice in quick
// succession for a brand-new user — both calls see "no row yet" and
// both try to INSERT, and the second one hits `app_user_pkey`. Cache
// the in-flight promise per user id so concurrent callers share one
// attempt instead of racing each other.
const pendingProfileEnsures = new Map();

export function ensureAppUserProfile(user) {
  const pending = pendingProfileEnsures.get(user.id);
  if (pending) return pending;

  const promise = ensureAppUserProfileUncached(user).finally(() => {
    pendingProfileEnsures.delete(user.id);
  });
  pendingProfileEnsures.set(user.id, promise);
  return promise;
}

async function ensureAppUserProfileUncached(user) {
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

  if (error) {
    // Belt-and-braces for races the cache above can't catch (e.g. two
    // tabs signing in at once): if the row now exists because someone
    // else just won the insert, just read it back instead of failing.
    if (error.code === "23505") {
      const nowExisting = await fetchAppUserProfile(user.id);
      if (nowExisting) return nowExisting;
    }
    throw error;
  }
  return data;
}

// Profile is complete once every required "My details" field is saved —
// then the student can open Top Questions, Key Topics, and other pages.
export function isDetailsComplete(profile) {
  const hasCollege = Boolean(profile?.college_id || profile?.college_other_name?.trim());
  // Only first_name is required: the profile form takes one "Name" field
  // and stores the last word in last_name (a single-word name is fine).
  return Boolean(
    profile?.first_name?.trim() &&
      hasCollege &&
      profile?.university_id &&
      profile?.program_id &&
      profile?.branch_id &&
      profile?.current_sem &&
      profile?.phone?.trim(),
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
  collegeOtherName,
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

  const trimmedOtherCollege = collegeOtherName?.trim() || null;

  const payload = {
    first_name: firstName?.trim() || null,
    last_name: lastName?.trim() || null,
    college_id: trimmedOtherCollege ? null : collegeId || null,
    college_other_name: trimmedOtherCollege,
    university_id: universityId,
    program_id: programId,
    branch_id: branchId,
    current_sem: currentSem,
    phone,
    is_verified: false,
  };

  const { data, error } = await supabase
    .from("app_user")
    .update(payload)
    .eq("id", user.id)
    .select(PROFILE_SELECT)
    .maybeSingle();

  if (error) throw error;
  if (data) return data;

  // No profile row yet (e.g. ensureAppUserProfile has not run or failed):
  // create it with the submitted details instead of erroring out.
  const { data: inserted, error: insertError } = await supabase
    .from("app_user")
    .insert({ id: user.id, ...payload })
    .select(PROFILE_SELECT)
    .single();

  if (!insertError) return inserted;

  // Row appeared concurrently — retry the update once.
  if (insertError.code === "23505") {
    const { data: retried, error: retryError } = await supabase
      .from("app_user")
      .update(payload)
      .eq("id", user.id)
      .select(PROFILE_SELECT)
      .single();
    if (retryError) throw retryError;
    return retried;
  }

  throw insertError;
}
