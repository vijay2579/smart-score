import { ROUTES } from "./paths.js";

export function protectedRouteSignInPath(pathname) {
  return String(pathname ?? "").startsWith("/admin") ? ROUTES.adminSignIn : ROUTES.signIn;
}

// The caller must validate next with safeNextPath before passing it here.
export function guestSignInLandingPath(pathname, next) {
  if (next) return next;
  return pathname === ROUTES.adminSignIn ? ROUTES.adminUsers : ROUTES.dashboard;
}
