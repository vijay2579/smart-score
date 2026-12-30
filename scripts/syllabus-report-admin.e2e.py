"""Isolated UI test of the actual administrator report-access card.

Requires the existing Vite dev server. The HTML fixture mounts only the real
card and Redux store, not an authenticated app or admin-route bypass. Settings
read/save requests are intercepted locally; no account or live setting changes.
"""
import importlib.util
import json
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("public_dashboard_e2e", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)

FIXTURE = """<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main id="isolated-card"></main>
<script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;
window.__vite_plugin_react_preamble_installed__ = true;
const React = (await import('/node_modules/.vite/deps/react.js')).default;
const {createRoot} = (await import('/node_modules/.vite/deps/react-dom_client.js')).default;
const {Provider} = await import('/node_modules/.vite/deps/react-redux.js');
const {store} = await import('/src/store/store.js');
const {default: Card} = await import('/src/components/admin/SyllabusReportAccessSettingsCard.jsx');
createRoot(document.getElementById('isolated-card')).render(React.createElement(Provider, {store}, React.createElement(Card)));
</script></body></html>"""


class SyllabusReportAdminCardTest(unittest.TestCase):
    new_page = dashboard.PublicDashboardTest.new_page

    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def test_card_save_on_off_and_persisted_refetch_are_isolated(self):
        if urlsplit(dashboard.ORIGIN).hostname in {"smart-score.in", "www.smart-score.in"}:
            self.skipTest("Component fixture requires Vite; never mount test fixtures on the live build")
        for width, height in [(1440, 900), (390, 844)]:
            page, context, _ = self.new_page(width, height)
            state = {"required": True, "saves": [], "reads": 0}

            def settings_read(route):
                if route.request.method != "POST" or route.request.post_data_json.get("action") != "syllabusReportSettings":
                    route.fallback()
                    return
                state["reads"] += 1
                route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}, body=json.dumps({"data": {"signinRequired": state["required"], "previewLimit": 6, "maxQuestions": 40, "updatedAt": "2026-12-30T15:00:00Z"}}))

            def isolated_save(route):
                self.assertEqual(route.request.method, "POST")
                body = route.request.post_data_json
                self.assertEqual(set(body), {"p_signin_required"})
                self.assertIsInstance(body["p_signin_required"], bool)
                state["required"] = body["p_signin_required"]
                state["saves"].append(state["required"])
                route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps([{"id": 1, "signin_required": state["required"], "updated_at": "2026-12-30T15:01:00Z"}]))

            context.route(f"https://{dashboard.STAGING_HOST}{dashboard.STUDENT_PATH}", settings_read)
            context.route(f"https://{dashboard.STAGING_HOST}/rest/v1/rpc/save_syllabus_report_access", isolated_save)
            fixture_url = f"{dashboard.ORIGIN}/__isolated-fixture__/syllabus-report-admin"
            context.route(fixture_url, lambda route: route.fulfill(status=200, content_type="text/html", body=FIXTURE))
            page.goto(fixture_url, wait_until="domcontentloaded")
            card = page.get_by_test_id("syllabus-report-access-settings")
            card.wait_for()
            switch = page.get_by_role("checkbox", name="Require sign-in to view the full syllabus report", exact=True)
            page.wait_for_function("document.querySelector('input[type=checkbox]') && !document.querySelector('input[type=checkbox]').disabled")
            self.assertTrue(switch.is_checked())
            switch.uncheck()
            page.get_by_role("button", name="Save", exact=True).click()
            page.wait_for_function("document.querySelector('input[type=checkbox]') && !document.querySelector('input[type=checkbox]').disabled")
            self.assertEqual(state["saves"], [False])
            page.reload(wait_until="domcontentloaded")
            card.wait_for()
            page.wait_for_function("document.querySelector('input[type=checkbox]') && !document.querySelector('input[type=checkbox]').disabled")
            self.assertFalse(switch.is_checked())
            switch.check()
            page.get_by_role("button", name="Save", exact=True).click()
            page.wait_for_function("document.querySelector('input[type=checkbox]') && !document.querySelector('input[type=checkbox]').disabled")
            self.assertEqual(state["saves"], [False, True])
            self.assertGreaterEqual(state["reads"], 3)
            self.assertIn("6", card.inner_text())
            self.assertIn("40", card.inner_text())
            print(json.dumps({"isolated_admin_card": f"{width}x{height}", "saved_states": state["saves"], "refetch_reads": state["reads"], "live_mutations": 0}), flush=True)
            context.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
