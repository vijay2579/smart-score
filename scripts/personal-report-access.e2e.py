"""Isolated personal-report UI tests. All Supabase traffic is fulfilled locally.

Uses real saved-report pages, RTK endpoints, normalizers and question rendering.
Only external account/context/entitlement providers are replaced on this Vite
fixture page. No real login, report, payment, credit or processing operation runs.
"""
import importlib.util
import json
import os
from pathlib import Path
import sys
import unittest
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("dashboard_guard", Path(__file__).with_name("public-dashboard.e2e.py"))
dashboard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dashboard)

OWNER_A = "10000000-0000-4000-8000-000000000001"
OWNER_B = "20000000-0000-4000-8000-000000000002"
REPORT = "30000000-0000-4000-8000-000000000003"
SUBJECT = "40000000-0000-4000-8000-000000000004"
TOPICS = [{"id": f"50000000-0000-4000-8000-{n:012}", "unit_number": n, "name": f"Synthetic module {n}"} for n in range(1, 6)]
ROWS = [{"id": f"60000000-0000-4000-8000-{i:012}", "question_text": f"OWNER A SYNTHETIC QUESTION {i:02}: explain this isolated fixture concept.", "marks": 10, "topic_id": TOPICS[(i - 1) // 8]["id"], "topic_name": TOPICS[(i - 1) // 8]["name"], "unit_number": (i - 1) // 8 + 1} for i in range(1, 41)]

AUTH = """
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
const {useSyncExternalStore}=React;
export function useAuth() {
 const id=useSyncExternalStore(callback=>{window.addEventListener('fixture-account',callback);return ()=>window.removeEventListener('fixture-account',callback)},()=>window.fixtureOwner);
 return {user:{id},profile:{id,is_admin:false},loading:false,session:null};
}
"""
FIXTURE = """<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<div id="fixture"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
import '/src/styles/tailwind.css'; import '/src/styles/_buttons.scss';
const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js?v=fd4abad3')).default;
const {Provider}=await import('/node_modules/.vite/deps/react-redux.js?v=fd4abad3');
const {BrowserRouter,Routes,Route}=await import('/node_modules/.vite/deps/react-router-dom.js?v=fd4abad3');
const {store}=await import('/src/store/store.js');
const {default:InsightsPage}=await import('/src/pages/InsightsPage.jsx');
const {default:InsightReportPage}=await import('/src/pages/InsightReportPage.jsx');
window.fixtureStore=store;
createRoot(document.getElementById('fixture')).render(React.createElement(Provider,{store},React.createElement(BrowserRouter,null,React.createElement(Routes,null,
 React.createElement(Route,{path:'/__isolated-fixture__/personal-reports',element:React.createElement(InsightsPage)}),
 React.createElement(Route,{path:'/insights',element:React.createElement(InsightsPage)}),
 React.createElement(Route,{path:'/insights/:reportId',element:React.createElement(InsightReportPage)})))));
</script><style>html,body{height:100%!important;overflow:hidden!important}#fixture{height:100dvh;overflow-y:auto;overflow-x:hidden}</style></body></html>"""


def access(full, payments):
    return {"payments_enabled": payments, "subject_priced": True, "has_subscription": full and payments,
            "is_admin": False, "full_access": full, "preview_locked": not full, "preview_limit": 6,
            "max_questions": 40, "total_questions": 40, "returned_questions": 40 if full else 6,
            "subscription_required": not full}


def detail(full, payments):
    return {"id": REPORT, "subject_id": SUBJECT, "subject_name": "Synthetic owner-only subject",
            "headline": "Owner A fixture report", "syllabus_text": "Synthetic syllabus input",
            "extracted_topics": [], "extracted_keywords": [], "question_count": 40,
            "questions": ROWS if full else ROWS[:6], "ai_report": {"summary": "OWNER A FULL ANALYSIS"} if full else None,
            "created_at": "2026-12-30T12:00:00Z", "expires_at": "2027-01-29T12:00:00Z",
            "kept_while_shared": False, **access(full, payments)}


class PersonalReportAccessTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        dashboard.PublicDashboardTest.setUpClass.__func__(cls)

    @classmethod
    def tearDownClass(cls):
        dashboard.PublicDashboardTest.tearDownClass.__func__(cls)

    def fixture(self, full, payments, width=390, height=844):
        if urlsplit(dashboard.ORIGIN).hostname in {"smart-score.in", "www.smart-score.in"}:
            self.skipTest("Vite-only isolated fixture is never installed on the live build")
        context = self.browser.new_context(viewport={"width": width, "height": height}, service_workers="block")
        self.addCleanup(context.close)
        page = context.new_page()
        page.set_default_timeout(25000)
        state = {"owner": OWNER_A, "calls": [], "blocked": [], "pending": [], "hold": False}
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(lambda: self.assertEqual(errors, []))
        self.addCleanup(lambda: self.assertEqual(state["blocked"], []))
        context.add_init_script(f"window.fixtureOwner={json.dumps(OWNER_A)};window.fixturePayments={json.dumps(payments)}")

        def js_module(path, source):
            page.route(f"**/{path}*", lambda route: route.fulfill(status=200, content_type="text/javascript", body=source))
        js_module("src/context/AuthContext.jsx", AUTH)
        js_module("src/context/PaywallSettingsContext.jsx", "export function usePaywallSettings(){return {paymentsEnabled:window.fixturePayments,freeQuestionLimit:6}}")
        js_module("src/context/SelectedSubjectContext.jsx", f"export function useSelectedSubject(){{return {{subject:{{id:{json.dumps(SUBJECT)},full_name:'Synthetic owner-only subject'}}}}}}")
        js_module("src/context/UpgradeModalContext.jsx", "export function useUpgradeModal(){return {openUpgradeModal:()=>{window.fixtureOpenedUpgrade=true}}}")
        js_module("src/context/ToastContext.jsx", "export function useToast(){return {showToast:()=>{}}}")
        # Deliberately stale local access: server detail/list metadata must win.
        js_module("src/hooks/useSubjectAccess.js", "export function useSubjectAccess(){return {hasAccess:false,isPaidSubject:true,isLoading:false,pricing:{base_amount:99,currency:'INR',validity_days:180}}}")

        def fulfill(route, body):
            route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}, body=json.dumps(body))

        def network(route):
            parsed = urlsplit(route.request.url)
            if not parsed.hostname or not parsed.hostname.endswith(".supabase.co"):
                route.continue_()
                return
            request = route.request
            if parsed.hostname != dashboard.STAGING_HOST:
                state["blocked"].append(f"wrong project {parsed.hostname}")
                route.abort()
                return
            if request.method == "OPTIONS":
                route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS"})
                return
            path = parsed.path
            payload = request.post_data_json if request.method == "POST" else None
            state["calls"].append({"path": path, "method": request.method, "body": payload, "owner": state["owner"]})
            if path == "/rest/v1/rpc/get_my_syllabus_search_reports" and request.method == "POST":
                self.assertNotIn("p_user_id", payload)
                if state["owner"] != OWNER_A:
                    fulfill(route, [])
                else:
                    fulfill(route, [{"id": REPORT, "subject_id": SUBJECT, "subject_name": "Synthetic owner-only subject", "headline": "Owner A fixture report", "question_count": 40, "created_at": "2026-12-30T12:00:00Z", "expires_at": "2027-01-29T12:00:00Z", "kept_while_shared": False, "access": access(full, payments)}])
                return
            if path == "/rest/v1/rpc/get_my_syllabus_search_report" and request.method == "POST":
                self.assertEqual(payload, {"p_report_id": REPORT})
                if state["hold"]:
                    state["pending"].append(route)
                else:
                    fulfill(route, detail(full, payments) if state["owner"] == OWNER_A else None)
                return
            if path == dashboard.STUDENT_PATH and request.method == "POST" and payload.get("action") in {"topics", "topicUnits"}:
                fulfill(route, {"data": TOPICS})
                return
            if path == "/rest/v1/user_bookmark" and request.method == "GET":
                fulfill(route, [])
                return
            if path == "/rest/v1/report_share_settings" and request.method == "GET":
                fulfill(route, {"enabled": True})
                return
            state["blocked"].append(f"{request.method} {path}")
            route.abort()
        context.route("**/*", network)
        url = f"{dashboard.ORIGIN}/__isolated-fixture__/personal-reports"
        context.route(url, lambda route: route.fulfill(status=200, content_type="text/html", body=FIXTURE))
        page.goto(url, wait_until="domcontentloaded")
        page.locator(".insights-card").wait_for()
        self.assertEqual(page.locator(".insights-card").count(), 1)
        self.assertEqual(page.get_by_role("button", name="Unlock subject", exact=True).count(), 0 if full else 1)
        page.get_by_role("link", name="Owner A fixture report", exact=False).click()
        page.locator(".qs-report--modules-only").wait_for()
        return page, state, fulfill

    def visible_question_ids(self, page):
        page.wait_for_function("Object.values(window.fixtureStore.getState().contentApi.queries).every(q=>q.status!=='pending')")
        rows = page.evaluate("Object.values(window.fixtureStore.getState().contentApi.queries).find(q=>q.endpointName==='getSearchInsightById').data.questions")
        counts = {module: sum(row.get("unit_number") == module for row in rows) for module in range(1, 6)}
        mobile = page.locator(".module-acc").count() > 0
        page.wait_for_function("document.querySelectorAll('.module-acc__head,[role=tab]').length===5")
        ids = set()
        for module in range(1, 6):
            if not counts[module]:
                continue
            if mobile:
                for other in range(1, 6):
                    button = page.get_by_role("button", name=f"Module {other}", exact=True)
                    if other != module and button.get_attribute("aria-expanded") == "true":
                        button.click()
                head = page.get_by_role("button", name=f"Module {module}", exact=True)
                if head.get_attribute("aria-expanded") != "true":
                    head.click()
            else:
                page.get_by_role("tab", name=f"Module {module}", exact=True).click()
            page.locator("#fixture").evaluate("e=>e.scrollTop=0")
            module_ids = set()
            for _ in range(12):
                page.wait_for_timeout(75)
                module_ids.update(page.locator(".qs-report__matched-item").evaluate_all("els=>els.map(e=>e.id)"))
                if len(module_ids) >= counts[module]:
                    break
                page.locator("#fixture").evaluate("e=>e.scrollTop+=Math.max(200,e.clientHeight*.65)")
            self.assertEqual(len(module_ids), counts[module], f"Every authorized question in module {module} must be reachable")
            ids.update(module_ids)
        return ids

    def test_payments_off_full_owner_report_without_any_payment_wall(self):
        page, state, _ = self.fixture(full=True, payments=False)
        self.assertEqual(len(self.visible_question_ids(page)), 40)
        self.assertEqual(page.locator(".subject-paywall").count(), 0)
        self.assertIn("OWNER A SYNTHETIC QUESTION 40", page.locator("body").inner_text())
        self.assertTrue(any(call["path"].endswith("get_my_syllabus_search_report") for call in state["calls"]))

    def test_payments_on_unpaid_owner_receives_only_six_and_payment_cta(self):
        page, _, _ = self.fixture(full=False, payments=True, width=1440, height=900)
        self.assertEqual(len(self.visible_question_ids(page)), 6)
        self.assertEqual(page.locator(".subject-paywall").count(), 1)
        self.assertEqual(page.get_by_role("button", name="Unlock now", exact=True).count(), 1)
        self.assertNotIn("OWNER A SYNTHETIC QUESTION 07", page.content())
        self.assertNotIn("OWNER A FULL ANALYSIS", page.content())

    def test_paid_owner_gets_full_report_despite_stale_local_entitlement(self):
        page, _, _ = self.fixture(full=True, payments=True)
        self.assertEqual(len(self.visible_question_ids(page)), 40)
        self.assertEqual(page.locator(".subject-paywall").count(), 0)

    def test_account_change_clears_previous_owner_before_new_response(self):
        page, state, fulfill = self.fixture(full=True, payments=False)
        page.locator(".qs-report__matched-item").first.wait_for()
        self.assertGreater(page.locator(".qs-report__matched-item").count(), 0)
        state["owner"] = OWNER_B
        state["hold"] = True
        page.evaluate(f"window.fixtureOwner={json.dumps(OWNER_B)};window.dispatchEvent(new Event('fixture-account'))")
        page.wait_for_function("!document.body.textContent.includes('OWNER A SYNTHETIC QUESTION')")
        self.assertNotIn("OWNER A SYNTHETIC QUESTION", page.locator("body").inner_text())
        self.assertTrue(state["pending"])
        for route in state["pending"]:
            fulfill(route, None)
        state["pending"].clear()
        page.get_by_text("Report not found or expired", exact=True).wait_for()
        self.assertEqual(page.locator(".qs-report__matched-item").count(), 0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
