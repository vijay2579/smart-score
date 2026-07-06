import { isDetailsComplete } from "../auth";
import { hasLecturerAccount, isLecturerOnboardingComplete } from "../lecturerAccount";

/** Student onboarding gate — unchanged from pre-lecturer behavior. */
export function isStudentOnboardingComplete(profile) {
  return isDetailsComplete(profile);
}

/**
 * App-wide onboarding check. Students without a lecturer account use the
 * original student gate only; lecturer logic applies only after registration.
 */
export function isAppOnboardingComplete(profile, lecturer) {
  if (hasLecturerAccount(lecturer)) {
    return isLecturerOnboardingComplete(lecturer);
  }
  return isStudentOnboardingComplete(profile);
}
