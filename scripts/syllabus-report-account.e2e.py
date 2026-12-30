"""Isolated signed-in continuation check for the public syllabus report.

This mounts the real SelectedSubjectProvider, PublicSyllabusSearch, Redux store,
BrowserRouter, and component CSS in a Vite-only fixture. The only application
module replaced is AuthContext.jsx, through page.route on this fixture page, so
no Supabase Auth request or real account is used. Settings and syllabus-search
reads are synthetic local responses; no paid/search-credit/report writes are
permitted.

The 40 rows are an explicitly labeled synthetic isolated question-bank fixture.
They are bounded to eight rows per module and are not persisted anywhere.
"""
import importlib.util
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)

SYNTHETIC_USER_ID = "9f2c5b6d-3e6a-4a3a-9a2c-1f4d8e7b6c50"
BRANCH_ID = "11111111-1111-4111-8111-111111111111"
PROGRAM_ID = "a4f19e30-8dea-42ba-9f6c-8731daf3eae8"
UNIVERSITY_ID = "3ab5faeb-746d-471e-a626-bfa79ce126b3"
SUBJECT_ID = "739b8190-ab38-49b8-989a-b66c7382d91c"
CHANGED_SUBJECT_ID = "8a4c1e22-70be-4f5f-8b4d-5dbf4bb2a610"
SEMESTER = 3
DRAFT_KEY = "smart-score-syllabus-search-draft-v1"
FIXTURE_LABEL = "synthetic-isolated-40-question-fixture"
SYLLABUS = "MODULE 1: Data structures, arrays, linked lists, stacks and queues."

# Explicitly synthetic and bounded: eight distinct rows in each of five modules.
SYNTHETIC_ROWS = [
    {
        "id": f"{module:02d}{index:02d}0000-0000-4000-8000-000000000001",
        "question_text": f"Synthetic BCS302 module {module} question {index}: explain the relevant data-structure operation.",
        "topic_name": f"Synthetic module {module}",
        "unit_number": module,
        "marks": 5,
    }
    for module in range(1, 6)
    for index in range(1, 9)
]
FULL_RESULT = {
    "questions": SYNTHETIC_ROWS,
    "totalQuestions": 40,
    "returnedQuestions": 40,
    "previewLimit": 6,
    "maxQuestions": 40,
    "signinRequired": True,
    "previewLocked": False,
    "subscriptionRequired": False,
    "retrieval": {"mode": "keyword", "fixture": FIXTURE_LABEL},
    "message": None,
}

# AuthContext.jsx is replaced only for this independent fixture page. The real
# provider/component imports this module, but no AuthProvider or Supabase Auth
# implementation is loaded.
SYNTHETIC_AUTH_MODULE = f"""
const user = {{ id: {json.dumps(SYNTHETIC_USER_ID)}, email: "fixture-student@example.invalid" }};
export function useAuth() {{
  return {{ user, profile: null, session: {{ user }}, loading: false, error: null }};
}}
"""

FIXTURE = """<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><main id="isolated-account-fixture"></main>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
import '/src/styles/tailwind.css';
import '/src/styles/_buttons.scss';
const {createRoot} = (await import('/node_modules/.vite/deps/react-dom_client.js?v=fd4abad3')).default;
const {Provider} = await import('/node_modules/.vite/deps/react-redux.js?v=fd4abad3');
const {BrowserRouter} = await import('/node_modules/.vite/deps/react-router-dom.js?v=fd4abad3');
const {store} = await import('/src/store/store.js?t=1798644177331');
const {SelectedSubjectProvider, useSelectedSubject} = await import('/src/context/SelectedSubjectContext.jsx?t=1798644177331');
const {default: PublicSyllabusSearch} = await import('/src/components/syllabus/PublicSyllabusSearch.jsx?t=1798645023731');

function FixtureControls() {
  const {branchId, programId, universityId, semester, subject, setSubject} = useSelectedSubject();
  return React.createElement('section', { 'data-testid': 'fixture-selection' },
    React.createElement('p', { 'data-testid': 'fixture-branch-id' }, branchId || ''),
    React.createElement('p', { 'data-testid': 'fixture-program-id' }, programId || ''),
    React.createElement('p', { 'data-testid': 'fixture-university-id' }, universityId || ''),
    React.createElement('p', { 'data-testid': 'fixture-semester' }, String(semester || '')),
    React.createElement('p', { 'data-testid': 'fixture-subject-id' }, subject?.id || ''),
    React.createElement('button', {
      type: 'button',
      'data-testid': 'fixture-change-subject',
      onClick: () => setSubject({ id: '8a4c1e22-70be-4f5f-8b4d-5dbf4bb2a610', canonical_name: 'Synthetic changed subject', full_name: 'Synthetic changed subject', semester: 3 }),
    }, 'Change fixture subject'),
  );
}

function Fixture() {
  return React.createElement(Provider, {store},
    React.createElement(BrowserRouter, null,
      React.createElement(SelectedSubjectProvider, null,
        React.createElement(FixtureControls),
        React.createElement(PublicSyllabusSearch),
      ),
    ),
  );
}

createRoot(document.getElementById('isolated-account-fixture')).render(React.createElement(Fixture));
</script></body></html>"""


class SyllabusReportAccountContinuationTest(unittest.TestCase):
    new_page = dashboard.PublicDashboardTest.new_page

    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def test_signed_in_draft_resumes_full_report_and_subject_change_clears_results(self):
        if urlsplit(dashboard.ORIGIN).hostname in {"smart-score.in", "www.smart-score.in"}:
            self.skipTest("Fixture requires Vite; never mount it on the live build")

        page, context, _ = self.new_page(390, 844, True)
        state = {"settings": 0, "search": [], "forbidden_supabase": []}

        draft = {
            "text": SYLLABUS,
            "branchId": BRANCH_ID,
            "programId": PROGRAM_ID,
            "universityId": UNIVERSITY_ID,
            "semester": SEMESTER,
            "subject": {"id": SUBJECT_ID, "label": "BCS302 Data Structures"},
            "resumeSearch": True,
            "returnPath": "/search/syllabus",
        }
        context.add_init_script(
            f"sessionStorage.setItem({json.dumps(DRAFT_KEY)}, {json.dumps(json.dumps(draft))})",
        )

        def synthetic_auth(route):
            route.fulfill(
                status=200,
                content_type="text/javascript",
                headers={"Cache-Control": "no-store"},
                body=SYNTHETIC_AUTH_MODULE,
            )

        # Deliberately page-scoped: this replacement cannot affect another test
        # page or the resident application, and does not bypass an app route.
        page.route(f"**/src/context/AuthContext.jsx*", synthetic_auth)

        def isolated_read(route):
            if route.request.method != "POST":
                route.fallback()
                return
            payload = route.request.post_data_json
            action = payload.get("action")
            if action == "syllabusReportSettings":
                state["settings"] += 1
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"},
                    body=json.dumps({"data": {"signinRequired": True, "previewLimit": 6, "maxQuestions": 40, "updatedAt": None}}),
                )
                return
            if action == "syllabusSearch":
                self.assertEqual(payload.get("subjectId"), SUBJECT_ID)
                self.assertEqual(payload.get("text"), SYLLABUS)
                state["search"].append(payload)
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"},
                    body=json.dumps({"data": FULL_RESULT}),
                )
                return
            route.fallback()

        context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", isolated_read)
        fixture_url = f"{dashboard.ORIGIN}/__isolated-fixture__/syllabus-report-account"
        context.route(fixture_url, lambda route: route.fulfill(status=200, content_type="text/html", body=FIXTURE))

        def record_forbidden_supabase(request):
            parsed = urlsplit(request.url)
            if parsed.hostname and parsed.hostname.endswith(".supabase.co"):
                allowed = parsed.hostname == dashboard.STAGING_HOST and parsed.path == dashboard.STUDENT_PATH
                if not allowed:
                    state["forbidden_supabase"].append(f"{request.method} {parsed.hostname}{parsed.path}")

        page.on("request", record_forbidden_supabase)
        page.goto(fixture_url, wait_until="domcontentloaded")

        page.get_by_test_id("public-syllabus-search").wait_for()
        page.get_by_test_id("fixture-selection").wait_for()
        page.wait_for_function(
            "([branch, program, university, semester, subject]) => "
            "document.querySelector('[data-testid=fixture-branch-id]')?.textContent === branch && "
            "document.querySelector('[data-testid=fixture-program-id]')?.textContent === program && "
            "document.querySelector('[data-testid=fixture-university-id]')?.textContent === university && "
            "document.querySelector('[data-testid=fixture-semester]')?.textContent === semester && "
            "document.querySelector('[data-testid=fixture-subject-id]')?.textContent === subject",
            arg=[BRANCH_ID, PROGRAM_ID, UNIVERSITY_ID, str(SEMESTER), SUBJECT_ID],
        )
        self.assertEqual(page.get_by_label("Syllabus content", exact=True).input_value(), SYLLABUS)

        page.get_by_test_id("syllabus-preview-results").wait_for()
        page.wait_for_function("document.querySelectorAll('[data-testid=syllabus-preview-question]').length === 40")
        self.assertEqual(page.get_by_test_id("syllabus-preview-question").count(), 40)
        self.assertEqual(page.get_by_test_id("syllabus-preview-signin").count(), 0)
        self.assertIn("40 matching questions", page.get_by_test_id("syllabus-preview-results").inner_text())
        self.assertGreaterEqual(state["settings"], 1)
        self.assertEqual(len(state["search"]), 1)
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_KEY))
        self.assertEqual(state["forbidden_supabase"], [], "Signed-in continuation must not call Auth, paid, or write endpoints")

        page.get_by_test_id("fixture-change-subject").click()
        page.wait_for_function(
            "subject => document.querySelector('[data-testid=fixture-subject-id]')?.textContent === subject",
            arg=CHANGED_SUBJECT_ID,
        )
        page.wait_for_function("!document.querySelector('[data-testid=syllabus-preview-results]')")
        self.assertEqual(page.get_by_test_id("syllabus-preview-results").count(), 0)
        self.assertEqual(page.get_by_test_id("syllabus-preview-question").count(), 0)
        self.assertIsNone(page.evaluate("key => sessionStorage.getItem(key)", DRAFT_KEY))
        self.assertEqual(len(state["search"]), 1, "Changing subject must not resume the cleared draft or issue another search")
        self.assertEqual(state["forbidden_supabase"], [])

        print(
            json.dumps(
                {
                    "fixture": FIXTURE_LABEL,
                    "synthetic_user": SYNTHETIC_USER_ID,
                    "profile_branch": None,
                    "restored_subject": SUBJECT_ID,
                    "restored_semester": SEMESTER,
                    "automatic_searches": len(state["search"]),
                    "full_questions": 40,
                    "signin_cta": False,
                    "draft_cleared_after_success": True,
                    "changed_subject_cleared_results": True,
                    "paid_or_auth_calls": 0,
                }
            ),
            flush=True,
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
