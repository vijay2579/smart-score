import assert from "node:assert/strict";
import test from "node:test";
import { ROUTES } from "../src/routes/paths.js";
import { showsGlobalFilterBar } from "../src/utils/filterBarRoutes.js";

test("academic selectors remain mounted on AWS trailing-slash deep-link reloads", () => {
  for (const path of [ROUTES.mostAppeared, ROUTES.predictionAnalysis, ROUTES.mostTopics, ROUTES.mostKeywords, ROUTES.predicted, ROUTES.browsePaper, ROUTES.bookmarks, ROUTES.syllabusSearch]) {
    assert.equal(showsGlobalFilterBar(path), true, path);
    assert.equal(showsGlobalFilterBar(`${path}/`), true, `${path}/`);
  }
});

test("normalizing a trailing slash does not enable filters on unrelated routes", () => {
  for (const path of ["/", "/dashboard/", "/insights/", "/admin/questions/", "/questions/most-appeared-extra/", null, undefined]) {
    assert.equal(showsGlobalFilterBar(path), false, String(path));
  }
});
