import test from "node:test";
import assert from "node:assert/strict";
import { STUDENT_PAGES, normalizePageAccess, pageKeyForPath } from "../src/lib/pageAccess.js";
import {
  normalizePageAccessResponse,
  validatePageAccessSettings,
} from "../src/store/contentApi/endpoints/pageAccessValidation.js";
import { ROUTES } from "../src/routes/paths.js";

function allPublic() {
  return Object.fromEntries(STUDENT_PAGES.map(({ key }) => [key, false]));
}

test("the policy registry contains exactly the fifteen student page keys", () => {
  assert.equal(STUDENT_PAGES.length, 15);
  assert.equal(new Set(STUDENT_PAGES.map((page) => page.key)).size, 15);
  assert.equal(pageKeyForPath(`${ROUTES.insights}/abc123`), "insightReport");
  assert.equal(pageKeyForPath(ROUTES.adminSettings), null);
});

test("policy rows normalize only a complete unique fifteen-row response", () => {
  const rows = STUDENT_PAGES.map(({ key }) => ({ page_key: key, login_required: false }));
  assert.deepEqual(normalizePageAccess(rows), allPublic());
  assert.deepEqual(normalizePageAccessResponse({ data: rows }), allPublic());
  assert.equal(normalizePageAccess(rows.slice(1)), null);
  assert.equal(normalizePageAccess([...rows, rows[0]]), null);
  assert.equal(normalizePageAccess(rows.map((row, index) => index === 0 ? { ...row, login_required: "false" } : row)), null);
});

test("settings validation accepts the exact flat policy map and canonicalizes key order", () => {
  const input = { ...allPublic(), details: true };
  const result = validatePageAccessSettings(input);
  assert.equal(result.ok, true);
  assert.equal(result.value.details, true);
  assert.deepEqual(Object.keys(result.value), STUDENT_PAGES.map(({ key }) => key));
});

test("settings validation rejects missing, extra, nested, and non-boolean values", () => {
  const base = allPublic();
  assert.equal(validatePageAccessSettings({ ...base, details: undefined }).ok, false);
  const { details: _details, ...missing } = base;
  assert.equal(validatePageAccessSettings(missing).ok, false);
  assert.equal(validatePageAccessSettings({ ...base, unexpected: false }).ok, false);
  assert.equal(validatePageAccessSettings({ ...base, details: { required: true } }).ok, false);
  assert.equal(validatePageAccessSettings(null).ok, false);
});
