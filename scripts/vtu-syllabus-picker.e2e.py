"""VTU picker regressions using allowlisted staging reads and isolated read failures.

Never logs in, submits a search, creates reports, spends credits or processes papers.
Official PDF links are inspected but never opened by these browser tests.
"""
import importlib.util
import json
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)


class VtuSyllabusPickerTest(unittest.TestCase):
    new_page = dashboard.PublicDashboardTest.new_page

    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def open_search(self, page):
        # Root works on the actual AWS site even where deep-link HTTP status is 404.
        page.set_default_timeout(20000)
        page.goto(f"{dashboard.ORIGIN}/", wait_until="domcontentloaded")
        page.wait_for_selector(dashboard.CARDS)
        for path in ["/questions/predicted", "/questions/prediction-analysis"]:
            self.assertEqual(page.locator(f'a[href="{path}"]').count(), 0)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_selector(".qs-report__matched-item")
        toggle = page.get_by_role("button", name="Toggle sidebar", exact=True)
        if toggle.is_visible():
            toggle.click()
        page.locator('a[href="/search/syllabus"]:visible').first.click()
        page.get_by_test_id("public-syllabus-search").wait_for()
        return page.get_by_role("button", name="Load VTU syllabus", exact=True)

    def open_picker(self, page, scheme="2022"):
        trigger = page.get_by_role("button", name="Load VTU syllabus", exact=True)
        trigger.click()
        dialog = page.get_by_role("dialog")
        dialog.wait_for()
        page.get_by_label("VTU syllabus scheme", exact=True).select_option(scheme)
        return dialog

    def wait_modules(self, page):
        page.wait_for_function("document.querySelectorAll('.vtu-picker__module').length === 5")
        page.locator(".vtu-picker__source--verified").wait_for()
        self.assertEqual(page.locator(".vtu-picker__course-card h3").inner_text(), "BCS302")
        self.assertEqual(page.get_by_role("link", name="Open official source", exact=True).get_attribute("href"),
                         "https://vtu.ac.in/pdf/2022_3to8/2csessyll.pdf")

    def test_01_real_official_course_responsive_layout_focus_and_scroll(self):
        for width, height, touch in [(320, 640, True), (390, 844, True), (768, 1024, False), (1440, 900, False), (844, 390, True)]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = self.new_page(width, height, touch)
                trigger = self.open_search(page)
                dialog = self.open_picker(page)
                self.wait_modules(page)
                metrics = dialog.evaluate("""e => {
                  const r=e.getBoundingClientRect(), b=e.querySelector('.vtu-picker__body');
                  const f=e.querySelector('.vtu-picker__footer').getBoundingClientRect();
                  return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:e.clientWidth,
                    contentWidth:e.scrollWidth,bodyHeight:b.clientHeight,bodyWidth:b.clientWidth,
                    bodyContentWidth:b.scrollWidth,overflow:getComputedStyle(b).overflowY,
                    footerTop:f.top,footerBottom:f.bottom};
                }""")
                self.assertGreaterEqual(metrics["x"], -1)
                self.assertGreaterEqual(metrics["y"], -1)
                self.assertLessEqual(metrics["right"], width + 1)
                self.assertLessEqual(metrics["bottom"], height + 1)
                self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
                self.assertLessEqual(metrics["bodyContentWidth"], metrics["bodyWidth"] + 1)
                self.assertGreater(metrics["bodyHeight"], 48)
                self.assertEqual(metrics["overflow"], "auto")
                close = page.get_by_role("button", name="Close VTU syllabus picker", exact=True)
                close.focus()
                page.keyboard.press("Shift+Tab")
                self.assertEqual(page.evaluate("document.activeElement.textContent.trim()"), "Use entire syllabus")
                page.keyboard.press("Tab")
                self.assertEqual(page.evaluate("document.activeElement.getAttribute('aria-label')"), "Close VTU syllabus picker")
                last_module = page.locator(".vtu-picker__module-toggle").last
                last_module.scroll_into_view_if_needed()
                last_module.click()
                self.assertEqual(last_module.get_attribute("aria-expanded"), "true")
                self.assertTrue(page.locator(".vtu-picker__module-body").last.is_visible())
                action = page.get_by_role("button", name="Use entire syllabus", exact=True).bounding_box()
                self.assertGreaterEqual(action["y"], 0)
                self.assertLessEqual(action["y"] + action["height"], height + 1)
                if width in (390, 1440, 844):
                    page.screenshot(path=f"/tmp/smartscore-vtu-picker-{width}.png", full_page=False)
                page.keyboard.press("Escape")
                dialog.wait_for(state="hidden")
                self.assertTrue(trigger.evaluate("e => e === document.activeElement"))
                print(json.dumps({"viewport": f"{width}x{height}", "exact_course": "2022 BCS302", "official_source_checked": True,
                                  "module_count": 5, "keyboard_trap_return": True, "footer_reachable": True, **metrics}), flush=True)
                context.close()

    def test_02_copy_module_add_and_replace_are_local_preparation_only(self):
        page, _, _ = self.new_page(390, 844, True)
        self.open_search(page)
        page.evaluate("Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText: async text => {window.__copiedSyllabus=text;}}})")
        field = page.get_by_label("Syllabus content", exact=True)
        field.fill("Existing student note")
        self.open_picker(page)
        self.wait_modules(page)
        page.get_by_role("button", name="Copy all", exact=True).click()
        page.wait_for_function("window.__copiedSyllabus?.includes('Module-5')")
        copied = page.evaluate("window.__copiedSyllabus")
        self.assertIn("Boolean", copied)
        self.assertNotIn("Course outcomes", copied)
        page.locator(".vtu-picker__module").first.get_by_role("button", name="Add", exact=True).click()
        page.get_by_role("dialog").wait_for(state="hidden")
        self.assertTrue(field.input_value().startswith("Existing student note"))
        self.assertIn("Module-1", field.input_value())
        self.open_picker(page)
        self.wait_modules(page)
        page.get_by_role("button", name="Use entire syllabus", exact=True).click()
        page.get_by_role("dialog").wait_for(state="hidden")
        self.assertNotIn("Existing student note", field.input_value())
        for n in range(1, 6):
            self.assertIn(f"Module-{n}", field.input_value())
        print("Copy/Add/Use entire syllabus affect only the local input; no search or generation submitted.", flush=True)

    def test_03_scheme_switch_cannot_reuse_old_content_or_substitute_a_course(self):
        page, _, _ = self.new_page(390, 844, True)
        self.open_search(page)
        self.open_picker(page)
        self.wait_modules(page)
        page.get_by_label("VTU syllabus scheme", exact=True).select_option("2025")
        self.assertEqual(page.locator(".vtu-picker__module").count(), 0)
        self.assertEqual(page.locator(".vtu-picker__source--verified").count(), 0)
        page.get_by_text("No exact 2025 syllabus for BCS302", exact=True).wait_for()
        self.assertTrue(page.get_by_role("button", name="Use entire syllabus", exact=True).is_disabled())
        self.assertTrue(page.get_by_role("button", name="Copy all", exact=True).is_disabled())
        self.assertEqual(page.locator(".vtu-picker__course-card").count(), 0)
        page.get_by_label("VTU syllabus scheme", exact=True).select_option("2022")
        self.wait_modules(page)
        print("2025 never substitutes 1BCS302 Java or another code for 2022 BCS302; 2022 restored explicitly.", flush=True)

    def test_04_list_and_content_outages_have_retry_without_stale_modules(self):
        for action in ["syllabusList", "syllabusContent"]:
            with self.subTest(action=action):
                page, context, _ = self.new_page(390, 844, True)
                self.open_search(page)
                failure = {"enabled": True}

                def intercept(route):
                    if route.request.method == "POST" and route.request.post_data_json.get("action") == action and failure["enabled"]:
                        route.fulfill(status=503, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body='{"error":"Isolated syllabus outage"}')
                    else:
                        route.fallback()

                context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", intercept)
                self.open_picker(page)
                page.get_by_role("dialog").get_by_role("alert").wait_for()
                self.assertEqual(page.locator(".vtu-picker__module").count(), 0)
                self.assertTrue(page.get_by_role("button", name="Use entire syllabus", exact=True).is_disabled())
                failure["enabled"] = False
                page.get_by_role("button", name="Try again", exact=True).click()
                self.wait_modules(page)
                context.close()
        print("Read-only list/content outage recovery passed with no live setting changes.", flush=True)

    def test_05_mismatched_returned_course_cannot_be_added(self):
        page, context, _ = self.new_page(390, 844, True)
        self.open_search(page)
        fixture = json.loads((Path(__file__).parent / "fixtures/vtu-syllabus/2022-BCS302-stored.json").read_text())["detail"]
        fixture["code"] = "1BCS302"

        def mismatch(route):
            if route.request.method == "POST" and route.request.post_data_json.get("action") == "syllabusContent":
                route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps({"data": fixture}))
            else:
                route.fallback()

        context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", mismatch)
        self.open_picker(page)
        page.get_by_text("Syllabus content is unavailable", exact=True).wait_for()
        self.assertEqual(page.locator(".vtu-picker__module").count(), 0)
        self.assertEqual(page.locator(".vtu-picker__source--verified").count(), 0)
        self.assertTrue(page.get_by_role("button", name="Use entire syllabus", exact=True).is_disabled())
        self.assertEqual(page.get_by_label("Syllabus content", exact=True).input_value(), "")


if __name__ == "__main__":
    unittest.main(verbosity=2)
