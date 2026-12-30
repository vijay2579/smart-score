import test from "node:test";
import assert from "node:assert/strict";
import { ROUTES } from "../src/routes/paths.js";
import { guestSignInLandingPath, protectedRouteSignInPath } from "../src/routes/routePolicy.js";

test("student route constants retain Overview and optional account sign-in", () => {
  assert.equal(ROUTES.dashboard, "/dashboard");
  assert.equal(ROUTES.home, "/");
  assert.equal(ROUTES.legacySignIn, "/signin");
  assert.equal(protectedRouteSignInPath("/subscriptions"), ROUTES.signIn);
});

test("admin routes preserve a separate sign-in path", () => {
  assert.equal(ROUTES.adminSignIn, "/admin/signin");
  assert.equal(protectedRouteSignInPath("/admin/users"), ROUTES.adminSignIn);
});

test("direct administrator sign-in lands on an existing guarded admin page", () => {
  assert.equal(guestSignInLandingPath(ROUTES.adminSignIn, null), ROUTES.adminUsers);
  assert.equal(guestSignInLandingPath(ROUTES.signIn, null), ROUTES.dashboard);
});

test("a caller-validated next path takes precedence for either sign-in route", () => {
  assert.equal(guestSignInLandingPath(ROUTES.adminSignIn, "/admin/settings"), "/admin/settings");
  assert.equal(guestSignInLandingPath(ROUTES.signIn, "/bookmarks"), "/bookmarks");
});
