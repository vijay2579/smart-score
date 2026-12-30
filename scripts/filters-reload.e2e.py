"""Read-only Top Questions reload regression; requires Python Playwright and Chromium.

Run the managed Preview server first, then:
    python3 scripts/filters-reload.e2e.py

Set FILTERS_RELOAD_ORIGIN to the actual read-only site when validating the deployed
bundle. The guard permits only staging metadata/academic reads and never logs in or
writes reports, accounts, credits, papers, or settings.
"""

import json
import os
import re
import unittest
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


ORIGIN = os.environ.get("FILTERS_RELOAD_ORIGIN", "http://127.0.0.1:3000").rstrip("/")
STAGING_HOST = "oxzejyvnegziudlolxow.supabase.co"
CATALOG_PATH = "/functions/v1/public-vtu-catalog"
STUDENT_PATH = "/functions/v1/student-page-data"
READ_ACTIONS = {
    "access",
    "publicSettings",
    "questions",
    "topics",
    "topicUnits",
    "schemes",
    "papers",
    "paperQuestions",
    "appearances",
    "predictionStats",
    "subjectPricing",
    "syllabusList",
    "syllabusContent",
    "syllabusReportSettings",
    "syllabusSearch",
}
BAR = ".global-filter-bar"
SUBJECT_INPUT = ".global-filter-bar__subject-cascade > .searchable-select:last-child input"


class FiltersReloadTest(unittest.TestCase):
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

    def new_page(self, width, height):
        context = self.browser.new_context(
            viewport={"width": width, "height": height},
            has_touch=width < 768,
            is_mobile=width < 768,
            reduced_motion="reduce",
            service_workers="block",
        )
        self.addCleanup(context.close)
        violations = []
        errors = []

        def guard(route):
            request = route.request
            url = urlsplit(request.url)
            if url.hostname and url.hostname.endswith(".supabase.co"):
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
                    action = (request.post_data_json or {}).get("action")
                    if action not in allowed:
                        violations.append(f"Unexpected read action: {action}")
                        route.abort()
                        return
                    self.assertNotIn("apikey", request.headers)
                    self.assertNotIn("authorization", request.headers)
            route.continue_()

        context.route("**/*", guard)
        page = context.new_page()
        page.set_default_timeout(45000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(lambda: self.assertEqual(violations, [], "Unexpected Supabase request was blocked"))
        self.addCleanup(lambda: self.assertEqual(errors, [], "Frontend runtime exception"))
        return page

    def open_filter_controls(self, page):
        toggle = page.get_by_test_id("mobile-filter-toggle")
        if toggle.is_visible() and toggle.get_attribute("aria-expanded") == "false":
            toggle.click()

    def wait_for_empty_selector(self, page):
        page.goto(f"{ORIGIN}/questions/most-appeared/", wait_until="domcontentloaded")
        page.wait_for_selector(BAR)
        self.open_filter_controls(page)
        page.wait_for_selector('select[aria-label="Branch"]')
        page.wait_for_selector('input[placeholder="Semester"]')
        page.wait_for_selector(SUBJECT_INPUT)
        page.wait_for_function("document.querySelector('.global-filter-bar')?.dataset.selectionReady === 'true'")
        self.assertEqual(page.locator(BAR).get_attribute("data-selection-ready"), "true")
        self.assertTrue(page.locator('select[aria-label="Branch"]').is_visible())
        self.assertTrue(page.locator('input[placeholder="Semester"]').is_visible())
        self.assertTrue(page.locator(SUBJECT_INPUT).is_visible())

    def select_real_subject(self, page):
        branch = page.locator('select[aria-label="Branch"]')
        page.wait_for_function("document.querySelectorAll('select[aria-label=\\\"Branch\\\"] option').length > 1")
        cse_value = branch.locator("option").evaluate_all(
            "options => options.find(option => /Computer Science (?:&|and) Engineering/i.test(option.textContent))?.value || null"
        )
        self.assertIsNotNone(cse_value, "real CSE branch was not returned by staging catalog")
        branch.select_option(cse_value)

        semester = page.locator('input[placeholder="Semester"]')
        semester.click()
        page.get_by_role("button", name="Semester 3", exact=True).click()

        subject = page.locator(SUBJECT_INPUT)
        subject.fill("BCS302")
        option = page.locator(".searchable-select__option").filter(has_text=re.compile("BCS302", re.I)).first
        option.wait_for(state="visible")
        option.click()
        page.wait_for_function(
            "document.querySelector('.global-filter-bar__subject-cascade > .searchable-select:last-child input')?.value.trim()"
        )
        page.wait_for_function("document.querySelector('.global-filter-bar')?.dataset.selectionReady === 'true'")
        stored = page.evaluate(
            "Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.includes('selected-subject')))"
        )
        self.assertTrue(any('bcs302' in value.lower() for value in stored.values()), stored)

    def test_01_empty_startup_selector_is_visible_on_phone_and_desktop(self):
        for width, height in ((390, 844), (1440, 900)):
            with self.subTest(viewport=f"{width}x{height}"):
                page = self.new_page(width, height)
                page.goto(f"{ORIGIN}/questions/most-appeared", wait_until="domcontentloaded")
                page.evaluate("localStorage.clear()")
                page.reload(wait_until="domcontentloaded")
                self.wait_for_empty_selector(page)
                print(json.dumps({"viewport": f"{width}x{height}", "empty_selector": True}), flush=True)

    def test_02_real_guest_selection_survives_actual_reload_on_phone_and_desktop(self):
        for width, height in ((390, 844), (1440, 900)):
            with self.subTest(viewport=f"{width}x{height}"):
                page = self.new_page(width, height)
                page.goto(f"{ORIGIN}/questions/most-appeared", wait_until="domcontentloaded")
                page.evaluate("localStorage.clear()")
                page.reload(wait_until="domcontentloaded")
                self.wait_for_empty_selector(page)
                self.select_real_subject(page)

                self.open_filter_controls(page)
                before_subject = page.locator(SUBJECT_INPUT).input_value()
                page.reload(wait_until="domcontentloaded")
                page.wait_for_selector(BAR)
                page.wait_for_function("document.querySelector('.global-filter-bar')?.dataset.selectionReady === 'true'")
                page.wait_for_function(
                    "value => document.querySelector('.global-filter-bar__subject-cascade > .searchable-select:last-child input')?.value === value",
                    arg=before_subject,
                )
                page.wait_for_function("document.querySelectorAll('select[aria-label=\\\"Branch\\\"] option').length > 1")
                self.assertTrue(before_subject.strip())
                toggle = page.get_by_test_id("mobile-filter-toggle")
                if toggle.is_visible():
                    self.assertEqual(toggle.get_attribute("aria-expanded"), "false")
                    self.assertLess(page.locator(BAR).bounding_box()["height"], 150)
                    self.assertFalse(page.locator(SUBJECT_INPUT).is_visible())
                self.open_filter_controls(page)
                page.wait_for_selector(SUBJECT_INPUT)
                self.assertEqual(page.locator(SUBJECT_INPUT).input_value(), before_subject)
                self.assertTrue(page.locator(".global-filter-bar__filters").is_visible())
                print(
                    json.dumps(
                        {
                            "viewport": f"{width}x{height}",
                            "subject": before_subject,
                            "reload_restored": True,
                            "facets_visible": True,
                            "compact_mobile_entry": toggle.is_visible(),
                        }
                    ),
                    flush=True,
                )


if __name__ == "__main__":
    unittest.main(verbosity=2)
