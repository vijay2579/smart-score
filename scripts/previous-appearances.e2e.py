"""Responsive PreviousAppearances regression.

Uses the existing real BCS302 read-only staging history when available. The
failure case intercepts only the appearances read with a synthetic 503, then
releases it for the retry; it never logs in, writes data, downloads files, or
creates reports/accounts.

Run with the managed Vite server already listening on port 3000, or set
DASHBOARD_TEST_ORIGIN to a served Preview origin.
"""
import importlib.util
import json
from pathlib import Path
import unittest

from playwright.sync_api import expect


spec = importlib.util.spec_from_file_location(
    "public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py")
)
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)


class PreviousAppearancesTest(dashboard.PublicDashboardTest):
    def choose_bcs302(self, page):
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_selector(".qs-report__matched-item")

    def first_history_trigger(self, page):
        trigger = page.get_by_role("button", name="Show previous appearances", exact=True).first
        if trigger.count() == 0:
            locked = page.get_by_role("button", name="Unlock to view previous appearances", exact=True).first
            self.assertGreater(locked.count(), 0, "Expected either an accessible history trigger or the locked entitlement trigger")
            self.assertEqual(page.get_by_role("dialog").count(), 0)
            self.skipTest("The selected staging subject is preview-locked for history")
        return trigger

    def assert_dialog_geometry(self, page, width, height):
        dialog = page.get_by_role("dialog", name="Previous appearances", exact=True)
        dialog.wait_for()
        geometry = dialog.evaluate(
            """e => { const r=e.getBoundingClientRect(); return {
                left:r.left, right:r.right, top:r.top, bottom:r.bottom,
                width:r.width, height:r.height, clientWidth:e.clientWidth,
                scrollWidth:e.scrollWidth, scrollHeight:e.scrollHeight,
                clientHeight:e.clientHeight
            }}"""
        )
        self.assertGreater(geometry["width"], 0)
        self.assertGreater(geometry["height"], 0)
        self.assertGreaterEqual(geometry["left"], -1)
        self.assertLessEqual(geometry["right"], width + 1)
        self.assertGreaterEqual(geometry["top"], -1)
        self.assertLessEqual(geometry["bottom"], height + 1)
        self.assertLessEqual(geometry["scrollWidth"], geometry["clientWidth"] + 1)
        if width <= 500:
            self.assertGreaterEqual(geometry["width"], width - 24)
        if geometry["scrollHeight"] > geometry["clientHeight"]:
            body = page.locator(".previous-appearances__body")
            body_metrics = body.evaluate("e=>({width:e.clientWidth,contentWidth:e.scrollWidth,overflow:getComputedStyle(e).overflowY})")
            self.assertEqual(body_metrics["overflow"], "auto")
            self.assertLessEqual(body_metrics["contentWidth"], body_metrics["width"] + 1)

    def wait_for_history_state(self, page):
        page.wait_for_function(
            """() => document.querySelectorAll('.question-card__history-item').length > 0 ||
                document.querySelector('.question-card__history-empty') ||
                document.querySelector('.previous-appearances__state--error')"""
        )

    def test_responsive_portal_geometry_and_keyboard_pointer_touch_close(self):
        for width, height, touch in [
            (1440, 900, False),
            (768, 1024, False),
            (390, 844, True),
            (320, 640, True),
            (844, 390, True),
        ]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = self.new_page(width, height, touch)
                self.choose_bcs302(page)
                trigger = self.first_history_trigger(page)
                trigger_control = trigger.get_attribute("aria-controls")
                self.assertTrue(trigger_control)
                trigger = page.locator(f'button[aria-controls="{trigger_control}"]')
                trigger.click()
                self.assert_dialog_geometry(page, width, height)
                self.assertEqual(trigger.get_attribute("aria-expanded"), "true")
                self.assertEqual(page.get_by_role("dialog").get_attribute("aria-modal"), "true")
                self.wait_for_history_state(page)
                self.assertGreater(page.get_by_text("Question wording", exact=True).count(), 0)

                close = page.get_by_role("button", name="Close previous appearances", exact=True)
                expect(close).to_be_visible()
                close.click()
                page.wait_for_function("document.querySelector('[role=dialog]') === null")
                self.assertEqual(trigger.get_attribute("aria-expanded"), "false")
                page.wait_for_function("document.activeElement?.getAttribute('aria-label') === 'Show previous appearances'")

                trigger.click()
                page.get_by_role("dialog", name="Previous appearances", exact=True).wait_for()
                page.keyboard.press("Escape")
                page.wait_for_function("document.querySelector('[role=dialog]') === null")
                page.wait_for_function("document.activeElement?.getAttribute('aria-label') === 'Show previous appearances'")

                trigger.click()
                overlay = page.locator(".previous-appearances__overlay")
                overlay.click(position={"x": 2, "y": 2})
                page.wait_for_function("document.querySelector('[role=dialog]') === null")
                self.assertEqual(trigger.get_attribute("aria-expanded"), "false")
                print(
                    json.dumps(
                        {
                            "viewport": f"{width}x{height}",
                            "portal_in_viewport": True,
                            "near_full_width_phone": width <= 500,
                            "question_wording_visible": True,
                            "keyboard_escape": True,
                            "outside_pointer_close": True,
                            "touch_context": touch,
                        }
                    ),
                    flush=True,
                )
                context.close()

    def test_shared_filter_branch_semester_subject_row_fits_every_viewport(self):
        for width, height, touch in [
            (1440, 900, False),
            (768, 1024, False),
            (390, 844, True),
            (320, 640, True),
            (844, 390, True),
        ]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = self.new_page(width, height, touch)
                self.choose_bcs302(page)
                toggle = page.get_by_test_id("mobile-filter-toggle")
                if toggle.is_visible() and toggle.get_attribute("aria-expanded") == "false":
                    toggle.click()
                cascade = page.locator(".global-filter-bar__subject-cascade:visible").first
                cascade.wait_for()
                cascade_box = cascade.bounding_box()
                self.assertIsNotNone(cascade_box)
                self.assertGreater(cascade_box["width"], 0)
                self.assertLessEqual(cascade_box["x"] + cascade_box["width"], width + 1)
                metrics = cascade.evaluate(
                    "e=>({width:e.clientWidth,contentWidth:e.scrollWidth,children:[...e.children].map(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width}})})"
                )
                self.assertLessEqual(metrics["contentWidth"], metrics["width"] + 1)
                self.assertGreaterEqual(len(metrics["children"]), 3)
                controls = metrics["children"][:3]
                self.assertTrue(all(item["width"] > 0 for item in controls))
                self.assertLessEqual(max(item["right"] for item in controls), width + 1)
                if width < 768:
                    self.assertTrue(
                        all(item["width"] >= metrics["width"] - 2 for item in controls),
                        "phone controls should each use the full cascade width",
                    )
                    self.assertEqual(
                        len({round(item["top"]) for item in controls}),
                        3,
                        "phone controls should occupy separate rows",
                    )
                    facets = page.locator(".global-filter-bar__filters:visible").first.evaluate(
                        "e=>({width:e.clientWidth-parseFloat(getComputedStyle(e).paddingLeft)-parseFloat(getComputedStyle(e).paddingRight),children:[...e.querySelectorAll(':scope > .global-filter-bar__filter-item')].map(n=>{const r=n.getBoundingClientRect();return {width:r.width,top:r.top,bottom:r.bottom}})})"
                    )
                    self.assertGreaterEqual(len(facets["children"]), 4)
                    for index, field in enumerate(facets["children"]):
                        self.assertGreaterEqual(field["width"], facets["width"] - 2)
                        if index:
                            self.assertGreaterEqual(field["top"], facets["children"][index - 1]["bottom"] + 2)
                else:
                    self.assertLessEqual(
                        max(item["top"] for item in controls) - min(item["top"] for item in controls),
                        2,
                        "tablet and desktop controls should remain on one row",
                    )
                self.assertGreater(page.get_by_label("Branch", exact=True).count(), 0)
                branch_label = page.locator(".global-filter-bar__subject-cascade .subject-picker__branch-field > span").first
                label_metrics = branch_label.evaluate(
                    "e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {width:r.width,height:r.height,position:s.position,clip:s.clip,overflow:s.overflow}}"
                )
                self.assertLessEqual(label_metrics["width"], 1)
                self.assertLessEqual(label_metrics["height"], 1)
                self.assertEqual(label_metrics["position"], "absolute")
                self.assertIn("rect", label_metrics["clip"])
                self.assertLessEqual(page.locator("body").evaluate("e=>e.scrollWidth"), width + 1)
                print(json.dumps({"viewport": f"{width}x{height}", "filter_row": True, "branch_accessible": True, "visible_branch_title": False, "no_horizontal_overflow": True}), flush=True)
                context.close()

    def test_appearance_read_failure_is_friendly_and_retry_recovers(self):
        page, context, _ = self.new_page(390, 844, True)
        self.choose_bcs302(page)
        trigger = self.first_history_trigger(page)
        state = {"fail": True, "requests": 0}

        def appearance_failure(route):
            if route.request.method != "POST" or route.request.post_data_json.get("action") != "appearances":
                route.fallback()
                return
            state["requests"] += 1
            if state["fail"]:
                route.fulfill(
                    status=503,
                    content_type="application/json",
                    headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"},
                    body=json.dumps({"error": "Synthetic isolated appearance outage"}),
                )
            else:
                route.fallback()

        context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", appearance_failure)
        trigger.click()
        page.get_by_role("alert").filter(has_text="couldn’t load previous appearances").wait_for()
        self.assertNotIn("Synthetic isolated appearance outage", page.get_by_role("dialog").inner_text())
        self.assertGreaterEqual(state["requests"], 1)

        state["fail"] = False
        page.get_by_role("button", name="Try again", exact=True).click()
        page.wait_for_function(
            """() => !document.querySelector('.previous-appearances__state--error') &&
                (document.querySelectorAll('.question-card__history-item').length > 0 ||
                 document.querySelector('.question-card__history-empty'))"""
        )
        self.assertEqual(page.get_by_role("alert").filter(has_text="couldn’t load previous appearances").count(), 0)
        self.assertGreaterEqual(state["requests"], 2)
        print(json.dumps({"failure_state": True, "retry_recovered": True, "appearance_reads": state["requests"]}), flush=True)
        context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
