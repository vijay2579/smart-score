"""Read-only dashboard E2E checks; requires Python Playwright and Chromium.

Run the existing managed dev server first, then:
    python3 scripts/public-dashboard.e2e.py
Optionally set DASHBOARD_TEST_ORIGIN to the public Preview origin.
 All Supabase requests except allowlisted POST/OPTIONS staging reads are blocked.
No login, report generation, share creation, or paper processing is performed.
"""

import json
import os
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ORIGIN = os.environ.get("DASHBOARD_TEST_ORIGIN", "http://127.0.0.1:3000").rstrip("/")
STAGING_HOST = "oxzejyvnegziudlolxow.supabase.co"
CATALOG_PATH = "/functions/v1/public-vtu-catalog"
STUDENT_PATH = "/functions/v1/student-page-data"
READ_ACTIONS = {"access", "publicSettings", "questions", "topics", "topicUnits", "schemes", "papers", "paperQuestions", "appearances", "predictionStats", "subjectPricing", "syllabusList", "syllabusContent", "syllabusReportSettings", "syllabusSearch"}
ROOT = ".public-overview"
CARDS = ".public-overview__subject-list article"


class PublicDashboardTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(
            executable_path=os.environ.get("CHROMIUM_EXECUTABLE", "/usr/bin/chromium"),
            headless=True,
            args=["--no-sandbox"],
        )

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def new_page(self, width=1440, height=900, touch=False):
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=touch,
            is_mobile=touch,
            reduced_motion="reduce",
            service_workers="block",
        )
        self.addCleanup(context.close)
        violations = []
        catalog_requests = []

        def guard(route):
            request = route.request
            url = urlsplit(request.url)
            if url.hostname and url.hostname.endswith(".supabase.co"):
                # Figure/PDF assets are not needed for these text/navigation checks.
                # Block them before download; never parse or process a paper here.
                if url.hostname == STAGING_HOST and url.path.startswith("/storage/v1/"):
                    route.abort()
                    return
                if (
                    url.hostname != STAGING_HOST
                    or url.path not in (CATALOG_PATH, STUDENT_PATH)
                    or request.method not in ("POST", "OPTIONS")
                ):
                    violations.append(f"{request.method} {url.hostname}{url.path}")
                    route.abort()
                    return
                if request.method == "POST":
                    allowed = {"branches", "semesters", "subjects"} if url.path == CATALOG_PATH else READ_ACTIONS
                    if request.post_data_json.get("action") not in allowed:
                        violations.append(f"Unexpected read action: {request.post_data_json.get('action')}")
                        route.abort()
                        return
                    if url.path == CATALOG_PATH:
                        self.assertNotIn("apikey", request.headers)
                        self.assertNotIn("authorization", request.headers)
                        catalog_requests.append(request)
            route.continue_()

        context.route("**/*", guard)
        page = context.new_page()
        page.set_default_timeout(45000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(lambda: self.assertEqual(violations, [], "Unexpected Supabase request was blocked"))
        self.addCleanup(lambda: self.assertEqual(errors, [], "Frontend runtime exception"))
        return page, context, catalog_requests

    def open_catalog(self, page):
        page.goto(f"{ORIGIN}/dashboard", wait_until="domcontentloaded")
        page.wait_for_selector(CARDS)
        self.assertEqual(urlsplit(page.url).path.rstrip("/"), "/dashboard")
        self.assertEqual(page.locator("[role=alert]").count(), 0)
        selected = page.locator("#public-branch-select option:checked").inner_text()
        self.assertIn("CSE", selected)
        self.assertGreater(page.locator("#public-branch-select option").count(), 1)
        self.assertGreater(page.locator(CARDS).count(), 0)
        self.assertIn("shown", page.locator(".public-overview__result-count").inner_text())

    def test_01_responsive_scroll_reaches_footer_without_horizontal_clipping(self):
        for width, height, touch in [(1440, 900, False), (768, 1024, False), (390, 844, True), (320, 640, True)]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, requests = self.new_page(width, height, touch)
                self.open_catalog(page)
                metrics = page.locator(ROOT).evaluate("""e => ({
                    height:e.clientHeight, content:e.scrollHeight,
                    width:e.clientWidth, contentWidth:e.scrollWidth,
                    overflow:getComputedStyle(e).overflowY,
                    bodyOverflow:getComputedStyle(document.body).overflowY
                })""")
                self.assertEqual(metrics["overflow"], "auto")
                self.assertEqual(metrics["bodyOverflow"], "hidden")
                self.assertGreater(metrics["content"], metrics["height"])
                self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
                self.assertLess(metrics["height"], height)
                self.assertGreater(metrics["height"], height * 0.35)

                page.mouse.move(width - 30, height // 2)
                page.mouse.wheel(0, 650)
                page.wait_for_function("document.querySelector('.public-overview')?.scrollTop > 100")

                if touch:
                    page.locator(ROOT).evaluate("e => e.scrollTo({top:0, behavior:'instant'})")
                    page.wait_for_timeout(300)
                    session = context.new_cdp_session(page)
                    start_y, end_y = int(height * 0.82), int(height * 0.25)
                    session.send("Input.dispatchTouchEvent", {
                        "type": "touchStart",
                        "touchPoints": [{"x": width // 2, "y": start_y}],
                    })
                    for step in range(1, 9):
                        y = start_y + (end_y - start_y) * step / 8
                        session.send("Input.dispatchTouchEvent", {
                            "type": "touchMove",
                            "touchPoints": [{"x": width // 2, "y": y}],
                        })
                        page.wait_for_timeout(50)
                    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
                    page.wait_for_function("document.querySelector('.public-overview')?.scrollTop > 100")
                    session.detach()

                page.locator(ROOT).focus()
                page.keyboard.press("End")
                page.wait_for_function("""() => {
                    const e=document.querySelector('.public-overview');
                    return e && e.scrollTop + e.clientHeight >= e.scrollHeight - 3;
                }""")
                footer = page.get_by_role("link", name="Administrator sign in", exact=True).bounding_box()
                self.assertIsNotNone(footer)
                self.assertGreater(footer["y"], 0)
                self.assertLess(footer["y"] + footer["height"], height)
                self.assertTrue(any(request.method == "POST" for request in requests))
                print(json.dumps({"viewport": f"{width}x{height}", "shown": page.locator(CARDS).count(), "scroll": "wheel/keyboard" + ("/touch" if touch else ""), "footer_reachable": True}), flush=True)
                context.close()

    def test_02_search_scheme_and_selection_resets_use_real_metadata(self):
        page, _, _ = self.new_page(390, 844, True)
        self.open_catalog(page)
        initial_count = page.locator(CARDS).count()
        first_title = page.locator(f"{CARDS} h3").first.inner_text()
        search = page.get_by_label("Search this semester", exact=True)
        search.fill(first_title)
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("""title => {
            const cards=[...document.querySelectorAll('.public-overview__subject-list article')];
            return cards.length > 0 && cards.every(e=>e.textContent.toLowerCase().includes(title.toLowerCase()));
        }""", arg=first_title)
        self.assertGreater(page.locator(CARDS).count(), 0)
        page.get_by_role("button", name="Clear filters", exact=True).first.click()
        page.wait_for_function("count => document.querySelectorAll('.public-overview__subject-list article').length === count", arg=initial_count)

        scheme = page.get_by_role("button", name="2025 Scheme", exact=True)
        scheme.click()
        self.assertEqual(scheme.get_attribute("aria-pressed"), "true")
        search.fill("smartscore-no-match-qz9494")
        page.get_by_role("button", name="Search", exact=True).click()
        page.get_by_role("heading", name="No subjects match these filters.", exact=True).wait_for()
        self.assertEqual(page.locator(CARDS).count(), 0)
        self.assertEqual(page.locator(".public-overview__result-count").inner_text(), "0 shown")
        self.assertEqual(page.get_by_role("button", name="2025 Scheme", exact=True).get_attribute("aria-pressed"), "true")
        page.get_by_role("button", name="Clear filters", exact=True).first.click()
        page.wait_for_selector(CARDS)

        search.fill("pending search")
        page.get_by_role("button", name="2022 Scheme", exact=True).click()
        page.get_by_role("button", name="Semester 5", exact=True).click()
        page.wait_for_function("""() => !document.querySelector('.public-overview__loading') &&
            document.querySelector('#public-results-title').textContent.includes('Semester 5')""")
        self.assertEqual(search.input_value(), "")
        self.assertEqual(page.get_by_role("button", name="All schemes", exact=True).get_attribute("aria-pressed"), "true")
        civil = page.locator("#public-branch-select").evaluate("e => [...e.options].find(o=>o.text.includes('Civil Engineering')).value")
        search.fill("reset on branch change")
        page.locator("#public-branch-select").select_option(civil)
        page.wait_for_function("""() => !document.querySelector('.public-overview__loading') &&
            document.querySelector('.public-overview__results-context').textContent.includes('Civil Engineering') &&
            document.querySelector('#public-results-title').textContent.includes('Semester 1') &&
            document.querySelectorAll('.public-overview__subject-list article').length > 0""")
        self.assertEqual(search.input_value(), "")
        self.assertEqual(page.get_by_role("button", name="Semester 1", exact=True).get_attribute("aria-pressed"), "true")
        print("Real-data search, persistent scheme selection, clear filters, semester reset, and branch reset passed.", flush=True)

    def test_03_unavailable_catalog_can_be_retried_without_login(self):
        page, context, _ = self.new_page()
        offline = {"enabled": True}

        def catalog_failure(route):
            if offline["enabled"]:
                route.fulfill(status=503, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body='{"error":"Synthetic external-service failure"}')
            else:
                route.fallback()

        context.route(f"https://{STAGING_HOST}{CATALOG_PATH}", catalog_failure)
        page.goto(f"{ORIGIN}/dashboard", wait_until="domcontentloaded")
        page.get_by_role("alert").wait_for()
        self.assertIn("couldn't load", page.get_by_role("alert").inner_text())
        self.assertNotIn("Synthetic", page.get_by_role("alert").inner_text())
        self.assertEqual(page.locator(CARDS).count(), 0)
        offline["enabled"] = False
        page.get_by_role("button", name="Try again", exact=True).click()
        page.wait_for_selector(CARDS)
        self.assertEqual(page.get_by_role("alert").count(), 0)
        self.assertEqual(urlsplit(page.url).path.rstrip("/"), "/dashboard")
        print("Student-friendly unavailable state and real staging retry passed.", flush=True)

    def test_04_real_subject_opens_questions_with_visitor_sidebar(self):
        page, _, _ = self.new_page(390, 844, True)
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_url("**/questions/most-appeared")
        page.wait_for_selector(".qs-report__matched-item")
        self.assertGreater(page.locator(".qs-report__matched-item").count(), 0)
        page.get_by_role("button", name="Toggle sidebar", exact=True).click()
        for path in ["/questions/predicted", "/questions/prediction-analysis", "/compare-question-paper"]:
            self.assertEqual(page.locator(f'a[href="{path}"]').count(), 0)
        for path in ["/search/syllabus", "/subscriptions", "/details"]:
            self.assertGreater(page.locator(f'a[href="{path}"]:visible').count(), 0)
        sidebar_link = page.locator('a[href="/questions/most-asked-topics"]:visible').first
        sidebar_link.wait_for(state="visible")
        sidebar_link.click()
        page.wait_for_url("**/questions/most-asked-topics")
        page.wait_for_selector(".accordion-list > *")
        self.assertNotIn("signin", page.url)
        self.assertGreater(page.locator(".accordion-list > *").count(), 0)
        print("Real BCS302 selection, populated questions, mobile sidebar and public topic navigation passed.", flush=True)

    def test_05_personal_pages_are_reachable_but_never_load_another_users_records(self):
        page, _, _ = self.new_page()
        for path in ["/bookmarks", "/subscriptions", "/details", "/results"]:
            page.goto(f"{ORIGIN}{path}", wait_until="domcontentloaded")
            page.get_by_test_id("guest-account-state").wait_for()
            self.assertNotIn("/signin", page.url)
            self.assertGreater(page.locator('a[href^="/account/signin"]').count(), 0)
        print("All personal page guest states passed without account, report, credit, result or processing requests.", flush=True)

    def test_06_predictions_and_syllabus_only_read_existing_data_for_guests(self):
        page, _, _ = self.new_page()
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_url("**/questions/most-appeared")

        page.goto(f"{ORIGIN}/questions/prediction-analysis", wait_until="domcontentloaded")
        page.get_by_test_id("public-prediction-questions").wait_for()
        page.wait_for_function("/[1-9]\\d* prior completed papers available/.test(document.querySelector('[data-testid=public-prediction-summary]')?.innerText || '')")
        self.assertIn("Recorded prior-bank matches:", page.get_by_test_id("public-prediction-summary").inner_text())

        page.goto(f"{ORIGIN}/questions/predicted", wait_until="domcontentloaded")
        page.get_by_test_id("public-prediction-questions").wait_for()
        self.assertIn("not a newly generated AI prediction", page.get_by_test_id("public-prediction-view").inner_text())

        page.goto(f"{ORIGIN}/search/syllabus", wait_until="domcontentloaded")
        syllabus = page.get_by_label("Syllabus content", exact=True)
        syllabus.fill("MODULE-1: Digital logic, bus arbitration and memory organization.")
        self.assertIn("bus arbitration", syllabus.input_value())
        self.assertIn("without login", page.locator("body").inner_text())
        page.get_by_test_id("syllabus-preview-search-button").wait_for()
        page.wait_for_function("!document.querySelector('[data-testid=syllabus-preview-search-button]').disabled")
        print("Historical summary, existing-question shortlist and functional guest syllabus form passed without generation or credit calls.", flush=True)

    def test_07_admin_policy_is_obeyed_and_unavailable_policy_fails_closed(self):
        page, context, _ = self.new_page()
        keys = ["dashboard", "mostAppeared", "predictionAnalysis", "mostTopics", "mostKeywords", "predicted", "browsePaper", "bookmarks", "syllabusSearch", "insights", "insightReport", "compareQuestionPaper", "vtuResults", "subscriptions", "details"]
        policy_mode = {"unavailable": False}

        def policy_read(route):
            if route.request.method != "POST" or route.request.post_data_json.get("action") != "access":
                route.fallback()
                return
            rows = [{"page_key": key, "login_required": key == "mostAppeared", "updated_at": None} for key in keys]
            route.fulfill(
                status=503 if policy_mode["unavailable"] else 200,
                content_type="application/json",
                headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"},
                body=json.dumps({"error": "Synthetic policy outage"} if policy_mode["unavailable"] else {"data": rows}),
            )

        context.route(f"https://{STAGING_HOST}{STUDENT_PATH}", policy_read)
        page.goto(f"{ORIGIN}/questions/most-appeared", wait_until="domcontentloaded")
        page.get_by_role("heading", name="Sign in required", exact=True).wait_for()
        self.assertTrue(page.url.endswith("/questions/most-appeared"))
        self.assertEqual(page.locator(".qs-report__matched-item").count(), 0)

        policy_mode["unavailable"] = True
        page.reload(wait_until="domcontentloaded")
        page.get_by_role("heading", name="Page access is temporarily unavailable", exact=True).wait_for()
        self.assertEqual(page.locator(".qs-report__matched-item").count(), 0)
        policy_mode["unavailable"] = False
        page.get_by_role("button", name="Try again", exact=True).click()
        page.get_by_role("heading", name="Sign in required", exact=True).wait_for()
        print("Synthetic administrator restriction and policy-outage fail-closed/retry passed; no live policy was changed.", flush=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
