"""Read-only syllabus-preview integration checks.

Uses real staging metadata/search for the enabled preview. The disabled-policy
case substitutes only external read responses, without changing live settings.
No Auth session, generation, report writes, credits, processing or PDF downloads.
"""
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from urllib.parse import parse_qs, urlsplit

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)

SYLLABUS = """MODULE 1: Digital logic, Boolean algebra, logic gates, Karnaugh maps,
combinational circuits, adders, subtractors, encoders, decoders and multiplexers.
MODULE 2: Computer organization, processor, instructions, addressing modes,
registers, bus organization, memory operations and instruction execution.
MODULE 3: Arithmetic operations, multiplication, division, floating point,
processor control, hardwired control, microprogrammed control and pipelining.
MODULE 4: Memory organization, cache memory, RAM, ROM, virtual memory,
memory hierarchy, mapping, locality, main memory and secondary storage.
MODULE 5: Input output organization, interrupts, DMA, bus arbitration,
synchronous and asynchronous buses, interfaces and peripheral devices."""


class SyllabusReportPreviewTest(unittest.TestCase):
    new_page = dashboard.PublicDashboardTest.new_page
    open_catalog = dashboard.PublicDashboardTest.open_catalog

    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def choose_bcs302(self, page):
        self.open_catalog(page)
        page.get_by_role("button", name="Semester 3", exact=True).click()
        page.wait_for_function("document.querySelector('#public-results-title').textContent.includes('Semester 3')")
        page.get_by_label("Search this semester", exact=True).fill("BCS302")
        page.get_by_role("button", name="Search", exact=True).click()
        page.wait_for_function("document.querySelectorAll('.public-overview__subject-list article').length === 1")
        page.get_by_test_id("public-open-subject").first.click()
        page.wait_for_selector(".qs-report__matched-item")

    def open_search(self, page):
        page.goto(f"{dashboard.ORIGIN}/search/syllabus", wait_until="domcontentloaded")
        page.get_by_test_id("public-syllabus-search").wait_for()
        page.get_by_label("Syllabus content", exact=True).fill(SYLLABUS)
        page.wait_for_function("!document.querySelector('[data-testid=syllabus-preview-search-button]').disabled")

    def submit_search(self, page):
        with page.expect_response(lambda r: r.url.endswith(dashboard.STUDENT_PATH) and r.request.method == "POST" and r.request.post_data_json.get("action") == "syllabusSearch") as response:
            page.get_by_test_id("syllabus-preview-search-button").click()
        self.assertEqual(response.value.status, 200)
        payload = response.value.json()["data"]
        page.get_by_test_id("syllabus-preview-results").wait_for()
        return payload

    def test_01_real_six_question_preview_and_mobile_end_reachability(self):
        for width, height, touch in [(1440, 900, False), (390, 844, True), (844, 390, True)]:
            with self.subTest(viewport=f"{width}x{height}"):
                page, context, _ = self.new_page(width, height, touch)
                self.choose_bcs302(page)
                self.open_search(page)
                data = self.submit_search(page)
                self.assertTrue(data["signinRequired"])
                self.assertTrue(data["previewLocked"])
                self.assertEqual(data["previewLimit"], 6)
                self.assertEqual(data["maxQuestions"], 40)
                self.assertEqual(len(data["questions"]), 6)
                self.assertEqual(data["returnedQuestions"], 6)
                self.assertGreater(data["totalQuestions"], 6)
                self.assertLessEqual(data["totalQuestions"], 40)
                self.assertEqual(data["retrieval"]["mode"], "keyword")
                self.assertEqual(page.get_by_test_id("syllabus-preview-question").count(), 6)
                self.assertNotIn("reportId", data)
                self.assertNotIn("aiReport", data)
                cta = page.get_by_test_id("syllabus-preview-signin")
                self.assertIn(str(data["totalQuestions"]), cta.inner_text())
                cta.scroll_into_view_if_needed()
                box = cta.bounding_box()
                self.assertGreaterEqual(box["y"], 0)
                self.assertLessEqual(box["y"] + box["height"], height + 1)
                geometry = page.get_by_role("region", name="Page content", exact=True).evaluate("e=>({width:e.clientWidth,content:e.scrollWidth,overflow:getComputedStyle(e).overflowY})")
                self.assertLessEqual(geometry["content"], geometry["width"] + 1)
                self.assertEqual(geometry["overflow"], "auto")
                print(json.dumps({"viewport": f"{width}x{height}", "server_questions": 6, "full_matching_set": data["totalQuestions"], "signin_cta_reachable": True, "private_actions": False}), flush=True)
                context.close()

    def test_02_signin_preserves_the_syllabus_and_subject_draft(self):
        page, _, _ = self.new_page(390, 844, True)
        self.choose_bcs302(page)
        self.open_search(page)
        self.submit_search(page)
        cta = page.get_by_test_id("syllabus-preview-signin")
        cta.get_by_role("button").click()
        page.wait_for_url("**/account/signin**")
        self.assertEqual(urlsplit(page.url).path.rstrip("/"), "/account/signin")
        self.assertTrue(parse_qs(urlsplit(page.url).query).get("next", [""])[0].startswith("/search/syllabus"))
        draft_values = page.evaluate("Object.values(sessionStorage)")
        self.assertTrue(any("Karnaugh" in value and "739b8190-ab38-49b8-989a-b66c7382d91c" in value for value in draft_values))
        page.goto(f"{dashboard.ORIGIN}/search/syllabus", wait_until="domcontentloaded")
        field = page.get_by_label("Syllabus content", exact=True)
        field.wait_for()
        self.assertIn("Karnaugh", field.input_value())
        self.assertNotIn("/signin", page.url)
        print("Visitor syllabus and selected subject retained in tab-local draft across sign-in navigation; no account login attempted.", flush=True)

    def test_03_disabled_report_gate_renders_full_read_only_fixture(self):
        page, context, _ = self.new_page(390, 844, True)
        self.choose_bcs302(page)
        # Obtain real public academic rows, then compose a bounded external-read
        # fixture for OFF. This does not save or toggle a staging setting.
        bank = page.evaluate("""async()=>{
            const response=await fetch('https://oxzejyvnegziudlolxow.supabase.co/functions/v1/student-page-data',{
              method:'POST',headers:{'Content-Type':'application/json'},
              body:JSON.stringify({action:'questions',subjectId:'739b8190-ab38-49b8-989a-b66c7382d91c',pageKey:'mostAppeared',schemeIds:[],search:''})
            });if(!response.ok)throw Error('Public bank unavailable');return (await response.json()).data;
        }""")
        rows, counts, seen = [], {}, set()
        for row in bank:
            unit = row.get("unit_number") or 0
            if row.get("id") in seen or counts.get(unit, 0) >= 8:
                continue
            seen.add(row["id"])
            counts[unit] = counts.get(unit, 0) + 1
            rows.append(row)
            if len(rows) == 40:
                break
        self.assertGreater(len(rows), 6)
        full = {"questions": rows, "totalQuestions": len(rows), "returnedQuestions": len(rows), "previewLimit": 6, "maxQuestions": 40, "signinRequired": False, "previewLocked": False, "subscriptionRequired": False, "retrieval": {"mode": "keyword"}, "message": None}

        def off_policy_read(route):
            if route.request.method != "POST":
                route.fallback()
                return
            action = route.request.post_data_json.get("action")
            if action == "syllabusReportSettings":
                data = {"signinRequired": False, "previewLimit": 6, "maxQuestions": 40, "updatedAt": None}
            elif action == "syllabusSearch":
                data = full
            else:
                route.fallback()
                return
            route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}, body=json.dumps({"data": data}))

        context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", off_policy_read)
        self.open_search(page)
        data = self.submit_search(page)
        self.assertFalse(data["previewLocked"])
        self.assertEqual(page.get_by_test_id("syllabus-preview-question").count(), len(rows))
        self.assertEqual(page.get_by_test_id("syllabus-preview-signin").count(), 0)
        last = page.get_by_test_id("syllabus-preview-question").last
        last.scroll_into_view_if_needed()
        self.assertTrue(last.is_visible())
        self.assertNotIn("/signin", page.url)
        print(json.dumps({"isolated_external_policy": "off", "real_fixture_questions": len(rows), "signin_wall": False, "last_question_reachable": True, "live_setting_changed": False}), flush=True)


if __name__ == "__main__":
    unittest.main(verbosity=2)
