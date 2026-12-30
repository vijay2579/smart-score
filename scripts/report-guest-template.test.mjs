import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function source(relativePath) {
  return readFile(resolve(root, relativePath), "utf8");
}

test("reports list uses the shared concise guest account card", async () => {
  const sourceText = await source("src/pages/InsightsPage.jsx");

  assert.match(sourceText, /import GuestAccountState from "\.\.\/components\/core\/GuestAccountState"/);
  assert.match(sourceText, /title="Sign in to view your reports"/);
  assert.match(sourceText, /description="Your saved Predicted Questions reports are linked to your account\."/);
  assert.doesNotMatch(sourceText, /Explore useful AI insights without an account/);
  assert.doesNotMatch(sourceText, /Compare question paper/);
});

test("private report address uses the shared concise guest account card", async () => {
  const sourceText = await source("src/pages/InsightReportPage.jsx");

  assert.match(sourceText, /import GuestAccountState from "\.\.\/components\/core\/GuestAccountState"/);
  assert.match(sourceText, /title="Sign in to view this report"/);
  assert.match(sourceText, /description="Sign in to the account that created this report to view it\."/);
  assert.doesNotMatch(sourceText, /No report lookup runs for visitors/);
  assert.doesNotMatch(sourceText, /Compare question paper/);
});

test("guest card keeps the current report or list address as the validated sign-in return path", async () => {
  const sourceText = await source("src/components/core/GuestAccountState.jsx");

  assert.match(sourceText, /location\.pathname\}\$\{location\.search\}\$\{location\.hash\}/);
  assert.match(sourceText, /ROUTES\.signIn\}\?next=\$\{next\}/);
});
