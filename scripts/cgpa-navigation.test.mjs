import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ROUTES } from "../src/routes/paths.js";
import { STUDENT_PAGES, pageKeyForPath } from "../src/lib/pageAccess.js";
import { showsGlobalFilterBar } from "../src/utils/filterBarRoutes.js";

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("calculator has a stable standalone URL with no academic selection requirement", () => {
  assert.equal(ROUTES.cgpaCalculator, "/cgpa-calculator");
  assert.equal(showsGlobalFilterBar(ROUTES.cgpaCalculator), false);
  assert.equal(showsGlobalFilterBar(`${ROUTES.cgpaCalculator}/`), false);
  assert.equal(pageKeyForPath(ROUTES.cgpaCalculator), null);
  assert.equal(pageKeyForPath(`${ROUTES.cgpaCalculator}/`), null);
  assert.equal(STUDENT_PAGES.length, 15, "local utility must not change the server-backed policy contract");
  assert.equal(pageKeyForPath(ROUTES.mostAppeared), "mostAppeared");
  assert.equal(pageKeyForPath(ROUTES.insights), "insights");
});

test("calculator is mounted in the student shell and listed in the route manifest", async () => {
  const app = await source("src/App.jsx");
  assert.match(app, /const CgpaCalculatorPage = lazy\(\(\) => import\("\.\/pages\/CgpaCalculatorPage"\)\)/);
  assert.match(app, /path=\{ROUTES\.cgpaCalculator\} element=\{<LazyPage component=\{CgpaCalculatorPage\}/);
  const manifest = JSON.parse(await source("public/manus-routes.json"));
  assert.deepEqual(manifest.routes.filter((route) => route.path === ROUTES.cgpaCalculator), [
    { path: ROUTES.cgpaCalculator, title: "CGPA Calculator" },
  ]);
});

test("desktop and mobile share the calculator navigation item and width measurement", async () => {
  const nav = await source("src/config/sidebarNav.js");
  const sidebar = await source("src/components/core/Sidebar.jsx");
  const width = await source("src/utils/sidebarWidth.js");
  assert.match(nav, /CGPA_CALCULATOR_NAV_ITEM = \{ to: ROUTES\.cgpaCalculator, label: "CGPA Calculator", icon: CalculatorIcon \}/);
  assert.match(sidebar, /to=\{CGPA_CALCULATOR_NAV_ITEM\.to\}/);
  assert.match(sidebar, /dataTour="sidebar-cgpa-calculator"/);
  assert.match(width, /topLevel\(CGPA_CALCULATOR_NAV_ITEM\.label\)/);
  for (const route of ["predicted", "predictionAnalysis", "compareQuestionPaper"]) {
    assert.doesNotMatch(nav, new RegExp(`to:\\s*ROUTES\\.${route}\\b`));
  }
});
