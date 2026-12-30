import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function source(relativePath) {
  return readFile(resolve(root, relativePath), "utf8");
}

const hiddenRouteRefs = ["ROUTES.predicted", "ROUTES.predictionAnalysis"];

function assertNoHiddenRouteLinks(text, fileName) {
  for (const routeRef of hiddenRouteRefs) {
    assert.doesNotMatch(text, new RegExp(`to\\s*=\\s*\\{${routeRef.replace(".", "\\.")}\\}`), `${fileName} must not link to ${routeRef}`);
  }
}

test("student sidebar omits both hidden prediction destinations", async () => {
  const nav = await source("src/config/sidebarNav.js");
  assertNoHiddenRouteLinks(nav, "sidebarNav.js");
  assert.doesNotMatch(nav, /AI_PREDICTED_QUESTIONS_LABEL/);
  assert.doesNotMatch(nav, /PREDICTION_ANALYSIS_LABEL/);
  assert.match(nav, /ROUTES\.syllabusSearch/);
  assert.doesNotMatch(nav, /ROUTES\.compareQuestionPaper/);
});

test("onboarding directions do not target or name the hidden destinations", async () => {
  const tour = await source("src/config/onboardingTourSteps.js");
  assertNoHiddenRouteLinks(tour, "onboardingTourSteps.js");
  assert.doesNotMatch(tour, /sidebar-predicted-exam-paper/);
  assert.doesNotMatch(tour, /Upcoming Paper Prediction/);
  assert.doesNotMatch(tour, /Previous Paper Prediction/);
  assert.doesNotMatch(tour, /Compare question paper|compareQuestionPaper/);
  assert.match(tour, /sidebar-ai-insights/);
  assert.match(tour, /Predicted Questions/);
});

test("student promotional and crosslink surfaces omit both hidden destinations", async () => {
  const files = [
    "src/pages/InsightsPage.jsx",
    "src/pages/InsightReportPage.jsx",
    "src/pages/CompareQuestionPaperPage.jsx",
    "src/components/dashboard/DashboardSubjectSpotlight.jsx",
    "src/components/core/ModelPapersSection.jsx",
    "src/components/core/PredictedExamPaperLocked.jsx",
    "src/components/core/PredictedExamPaperProofSection.jsx",
  ];

  for (const file of files) {
    const text = await source(file);
    assertNoHiddenRouteLinks(text, file);
  }

  const insights = await source("src/pages/InsightsPage.jsx");
  const report = await source("src/pages/InsightReportPage.jsx");
  const compare = await source("src/pages/CompareQuestionPaperPage.jsx");
  assert.doesNotMatch(insights, /Upcoming Paper Prediction|Previous Paper Prediction/);
  assert.doesNotMatch(report, /Upcoming Paper Prediction|Previous Paper Prediction/);
  assert.doesNotMatch(compare, /Upcoming Paper Prediction|Previous Paper Prediction/);
  assert.doesNotMatch(insights, /ROUTES\.compareQuestionPaper/);
  assert.doesNotMatch(report, /ROUTES\.compareQuestionPaper/);
  assert.match(compare, /ROUTES\.syllabusSearch/);
});

test("legacy prediction paths and admin controls remain declared", async () => {
  const paths = await source("src/routes/paths.js");
  const app = await source("src/App.jsx");
  const pageAccess = await source("src/lib/pageAccess.js");
  const sidebar = await source("src/config/sidebarNav.js");

  assert.match(paths, /predictionAnalysis:\s*"\/questions\/prediction-analysis"/);
  assert.match(paths, /predicted:\s*"\/questions\/predicted"/);
  assert.match(app, /path=\{ROUTES\.predictionAnalysis\}/);
  assert.match(app, /path=\{ROUTES\.predicted\}/);
  assert.match(app, /path=\{ROUTES\.compareQuestionPaper\}/);
  assert.match(pageAccess, /key: "predictionAnalysis"/);
  assert.match(pageAccess, /key: "predicted"/);
  assert.match(sidebar, /ROUTES\.adminPaperPredictions/);
  assert.match(sidebar, /ROUTES\.adminInsights/);
});

test("the hidden-route sign-in continuation is retained intentionally", async () => {
  const publicPrediction = await source("src/components/predictionAnalysis/PublicPredictionView.jsx");
  assert.match(publicPrediction, /ROUTES\.signIn/);
  assert.match(publicPrediction, /next=/);
  assert.match(publicPrediction, /ROUTES\.predicted/);
  assert.match(publicPrediction, /ROUTES\.predictionAnalysis/);
});
