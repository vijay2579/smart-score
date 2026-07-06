import { supabase } from "../utils/supabase";
import { lecturerDbErrorMessage } from "./lecturer/dbErrors";

const LECTURER_SELECT = `
  user_id,
  first_name,
  last_name,
  display_name,
  bio,
  phone,
  college_id,
  college_other_name,
  university_id,
  program_id,
  branch_id,
  college:college_id ( id, canonical_name, short_name, city, kea_code ),
  university:university_id ( id, name, short_name ),
  program:program_id ( id, name, code ),
  branch:branch_id ( id, name, code ),
  is_verified,
  status,
  total_points,
  lifetime_badge,
  annual_likes_count,
  annual_loyalty_tier,
  loyalty_year,
  onboarded_at,
  created_at,
  updated_at
`;

export function formatLecturerCollegeName(lecturer) {
  if (!lecturer) return "";
  return (
    lecturer.collegeOtherName?.trim() ||
    lecturer.college_other_name?.trim() ||
    lecturer.college?.canonicalName ||
    lecturer.college?.canonical_name ||
    lecturer.college?.shortName ||
    lecturer.college?.short_name ||
    ""
  );
}

export function normalizeLecturerRow(row) {
  if (!row) return null;
  return {
    userId: row.user_id,
    firstName: row.first_name,
    lastName: row.last_name,
    displayName: row.display_name,
    bio: row.bio,
    phone: row.phone,
    collegeId: row.college_id,
    collegeOtherName: row.college_other_name,
    universityId: row.university_id,
    programId: row.program_id,
    branchId: row.branch_id,
    college: row.college ?? null,
    university: row.university ?? null,
    program: row.program ?? null,
    branch: row.branch ?? null,
    isVerified: Boolean(row.is_verified),
    status: row.status,
    totalPoints: Number(row.total_points ?? 0),
    lifetimeBadge: row.lifetime_badge,
    annualLikesCount: Number(row.annual_likes_count ?? 0),
    annualLoyaltyTier: row.annual_loyalty_tier,
    loyaltyYear: Number(row.loyalty_year),
    onboardedAt: row.onboarded_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchLecturerAccount(userId) {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from("lecturers")
      .select(LECTURER_SELECT)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) return null;
    return normalizeLecturerRow(data);
  } catch {
    return null;
  }
}

export function isLecturerOnboardingComplete(lecturer) {
  const hasCollege = Boolean(lecturer?.collegeId || lecturer?.collegeOtherName?.trim());
  return Boolean(
    lecturer?.firstName?.trim() &&
      lecturer?.lastName?.trim() &&
      lecturer?.phone?.trim() &&
      hasCollege &&
      lecturer?.universityId &&
      lecturer?.programId &&
      lecturer?.branchId,
  );
}

export function hasLecturerAccount(lecturer) {
  return Boolean(lecturer?.userId);
}

export function isActiveLecturer(lecturer) {
  return (
    hasLecturerAccount(lecturer) &&
    lecturer.status === "active" &&
    lecturer.isVerified === true
  );
}

export async function saveLecturerDetails({
  firstName,
  lastName,
  phone,
  collegeId,
  collegeOtherName,
  universityId,
  programId,
  branchId,
  bio,
  subjectIds = [],
}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");

  const trimmedOtherCollege = collegeOtherName?.trim() || null;
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("lecturers")
    .upsert(
      {
        user_id: user.id,
        first_name: firstName?.trim() || null,
        last_name: lastName?.trim() || null,
        display_name: [firstName, lastName].filter(Boolean).join(" ").trim() || null,
        phone: phone?.trim() || null,
        college_id: trimmedOtherCollege ? null : collegeId || null,
        college_other_name: trimmedOtherCollege,
        university_id: universityId || null,
        program_id: programId || null,
        branch_id: branchId || null,
        bio: bio?.trim() || null,
        is_verified: false,
        status: "pending",
        onboarded_at: now,
        updated_at: now,
      },
      { onConflict: "user_id" },
    )
    .select(LECTURER_SELECT)
    .single();

  if (error) throw new Error(lecturerDbErrorMessage(error));

  const { error: deleteSubjectsError } = await supabase
    .from("lecturer_subject")
    .delete()
    .eq("user_id", user.id);
  if (deleteSubjectsError) throw new Error(lecturerDbErrorMessage(deleteSubjectsError));

  if (subjectIds.length > 0) {
    const rows = subjectIds.map((subjectId) => ({
      user_id: user.id,
      subject_id: subjectId,
      is_active: true,
    }));
    const { error: subjectError } = await supabase.from("lecturer_subject").insert(rows);
    if (subjectError) throw new Error(lecturerDbErrorMessage(subjectError));
  }

  return normalizeLecturerRow(data);
}
