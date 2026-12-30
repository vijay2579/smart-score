"""Vite-only trusted-device regressions; all external Auth/profile/device APIs are
synthetic. Real AuthProvider, SignInPage, idle hook and storage policy are mounted.
No real account login, credential, database write or device registration is used.
"""
import json
import os
from urllib.parse import urlsplit
import unittest
from playwright.sync_api import sync_playwright

ORIGIN = os.environ.get("DASHBOARD_TEST_ORIGIN", "http://127.0.0.1:3000").rstrip("/")
NOW = 1_800_000_000_000
HOUR = 60 * 60 * 1000
DAYS30 = 30 * 24 * HOUR
ADMIN = "fixture-admin-a"
OTHER = "fixture-admin-b"
PREFIX = "smart-score:trusted-device:"
INTENT = "smart-score:trusted-device-intent-v1"
ACTIVITY = "smart-score-last-activity-at"

SUPABASE = """
export const supabase={auth:{
 async getSession(){return {data:{session:window.fixtureSession},error:null}},
 onAuthStateChange(callback){window.fixtureCallback=callback;queueMicrotask(()=>callback('INITIAL_SESSION',window.fixtureSession));return {data:{subscription:{unsubscribe(){window.fixtureCallback=null}}}}}
}};
"""
AUTH = """
export async function ensureAppUserProfile(user){
 window.fixtureProfileCalls++;await new Promise(resolve=>setTimeout(resolve,150));
 while(window.fixtureHoldProfile) await new Promise(resolve=>setTimeout(resolve,20));
 return {id:user.id,is_admin:window.fixtureAdmins.includes(user.id)};
}
export async function signInWithGoogle(){window.fixtureGoogleCalls++;if(window.fixtureFailGoogle)throw new Error('Synthetic OAuth unavailable');}
export async function signInWithPassword(){window.fixturePasswordCalls++;}
export async function signOut(){window.fixtureSignouts++;window.fixtureEmit('SIGNED_OUT',null);}
export async function saveStudentDetails(){throw new Error('Profile mutation forbidden in this fixture')}
"""
DEVICE = """
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
export default function useDeviceSessionGuard(active,callbacks){React.useEffect(()=>{window.fixtureDeviceActive=active;window.fixtureDeviceCallbacks=callbacks},[active,callbacks])}
"""
FIXTURE = """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="fixture"></div><script type="module">
import RefreshRuntime from '/@react-refresh';
RefreshRuntime.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;window.__vite_plugin_react_preamble_installed__=true;
import React from '/node_modules/.vite/deps/react.js?v=fd4abad3';
const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js?v=fd4abad3')).default;
const {Provider}=await import('/node_modules/.vite/deps/react-redux.js?v=fd4abad3');
const {BrowserRouter}=await import('/node_modules/.vite/deps/react-router-dom.js?v=fd4abad3');
const signInSource=await (await fetch('/src/pages/SignInPage.jsx')).text();
const authUrl=signInSource.match(/from ["']([^"']*AuthContext[.]jsx[^"']*)["']/)[1];
const {AuthProvider,useAuth}=await import(authUrl);
const {default:SignInPage}=await import('/src/pages/SignInPage.jsx');
const stable={};const store={getState:()=>stable,subscribe:()=>()=>{},dispatch:a=>a};
function Probe(){const auth=useAuth();React.useEffect(()=>{window.fixtureAuth={id:auth.user?.id??null,admin:auth.profile?.is_admin??null,loading:auth.loading};window.fixtureSignOut=auth.signOut});return React.createElement(React.Fragment,null,React.createElement('output',{id:'auth-state'},JSON.stringify({id:auth.user?.id??null,admin:auth.profile?.is_admin??null,loading:auth.loading})),React.createElement(SignInPage,{administratorOnly:window.fixtureAdminPage}));}
createRoot(document.getElementById('fixture')).render(React.createElement(Provider,{store},React.createElement(BrowserRouter,null,React.createElement(AuthProvider,null,React.createElement(Probe)))));
</script></body></html>"""


class TrustedDeviceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if urlsplit(ORIGIN).hostname in {"smart-score.in", "www.smart-score.in"}:
            raise unittest.SkipTest("Synthetic Auth fixtures must never run on production")
        cls.playwright = sync_playwright().start()
        cls.browser = cls.playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXECUTABLE", "/usr/bin/chromium"), headless=True, args=["--no-sandbox"])

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()

    def fixture(self, account=None, grant=None, age=0, now=NOW, admins=None, admin_page=True, confirmed=True, intent=None, hold=False):
        context = self.browser.new_context(viewport={"width": 390, "height": 844}, service_workers="block")
        self.addCleanup(context.close)
        page = context.new_page()
        page.set_default_timeout(12000)
        errors, blocked = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        self.addCleanup(lambda: self.assertEqual(errors, []))
        self.addCleanup(lambda: self.assertEqual(blocked, []))
        config = dict(account=account, grant=grant, age=age, now=now, admins=admins if admins is not None else [ADMIN, OTHER], adminPage=admin_page, confirmed=confirmed, intent=intent, hold=hold)
        context.add_init_script("""(() => {
const config=CONFIG;
if(!sessionStorage.getItem('__fixture_initialized')){
 localStorage.clear();sessionStorage.clear();sessionStorage.setItem('__fixture_initialized','1');
 const user=config.account?{id:config.account,email_confirmed_at:config.confirmed?'synthetic-confirmed':null}:null;
 sessionStorage.setItem('__fixture_session',JSON.stringify(user?{user,access_token:'synthetic-not-valid'}:null));
 sessionStorage.setItem('__fixture_now',String(config.now));
 if(config.account)localStorage.setItem('smart-score-last-activity-at',String(config.now-config.age));
 if(config.grant){const r=config.grant;localStorage.setItem('smart-score:trusted-device:'+encodeURIComponent(r.userId),JSON.stringify({version:1,...r}));}
 if(config.intent!==null)sessionStorage.setItem('smart-score:trusted-device-intent-v1',JSON.stringify({version:1,enabled:config.intent,createdAt:config.now}));
}
window.fixtureNow=Number(sessionStorage.getItem('__fixture_now'));Date.now=()=>window.fixtureNow;
window.fixtureSession=JSON.parse(sessionStorage.getItem('__fixture_session'));window.fixtureAdmins=config.admins;
window.fixtureAdminPage=config.adminPage;window.fixtureHoldProfile=config.hold;
window.fixtureProfileCalls=0;window.fixtureGoogleCalls=0;window.fixturePasswordCalls=0;window.fixtureSignouts=0;window.fixtureToasts=[];
window.fixtureEmit=(event,id,confirmed=true)=>{
 const next=id?{user:{id,email_confirmed_at:confirmed?'synthetic-confirmed':null},access_token:'synthetic-not-valid'}:null;
 window.fixtureSession=next;sessionStorage.setItem('__fixture_session',JSON.stringify(next));window.fixtureCallback(event,next);
};
window.fixtureAdvance=now=>{window.fixtureNow=now;sessionStorage.setItem('__fixture_now',String(now));};
})();""".replace("CONFIG", json.dumps(config)))

        def js_module(path, source):
            page.route(f"**/{path}*", lambda route: route.fulfill(status=200, content_type="text/javascript", body=source))
        js_module("src/utils/supabase.js", SUPABASE)
        js_module("src/lib/auth.js", AUTH)
        js_module("src/hooks/useDeviceSessionGuard.js", DEVICE)
        js_module("src/context/ToastContext.jsx", "export function useToast(){return {showToast:(message)=>window.fixtureToasts.push(message)}}")
        js_module("src/store/contentApi/index.js", "export const contentApi={util:{resetApiState:()=>({type:'fixture/reset'})}}")

        def block_external(route):
            host = urlsplit(route.request.url).hostname or ""
            if host.endswith(".supabase.co"):
                blocked.append(route.request.method + " " + urlsplit(route.request.url).path)
                route.abort()
            else:
                route.continue_()
        context.route("**/*", block_external)
        url = ORIGIN + "/__isolated-fixture__/trusted-device"
        page.route(url, lambda route: route.fulfill(status=200, content_type="text/html", body=FIXTURE))
        page.goto(url, wait_until="domcontentloaded")
        page.locator("#auth-state").wait_for()
        if not hold:
            page.wait_for_function("window.fixtureAuth?.loading===false")
        return page

    def grant(self, user=ADMIN, created=NOW):
        return {"userId": user, "createdAt": created, "expiresAt": created + DAYS30}

    def stored(self, page, user=ADMIN):
        return page.evaluate("key=>JSON.parse(localStorage.getItem(key))", PREFIX + user)

    def test_01_admin_consent_default_off_and_student_option_absent(self):
        page = self.fixture()
        self.assertFalse(page.get_by_role("checkbox").is_checked())
        self.assertIn("private device", page.locator("#trusted-device-hint").inner_text())
        page = self.fixture(admin_page=False)
        self.assertEqual(page.get_by_role("checkbox").count(), 0)

    def test_02_oauth_consent_requires_verified_profile_then_fixed_reload_and_signout(self):
        page = self.fixture(hold=True)
        page.get_by_role("checkbox").check()
        page.get_by_role("button", name="Continue with Google").click()
        self.assertTrue(page.evaluate("key=>JSON.parse(sessionStorage.getItem(key)).enabled", INTENT))
        self.assertIsNone(self.stored(page))
        page.evaluate("id=>window.fixtureEmit('SIGNED_IN',id)", ADMIN)
        page.wait_for_function("window.fixtureProfileCalls===1")
        self.assertIsNone(self.stored(page))
        page.evaluate("window.fixtureHoldProfile=false")
        page.wait_for_function("window.fixtureAuth?.admin===true && !window.fixtureAuth.loading")
        self.assertEqual(self.stored(page), {"version": 1, **self.grant()})
        self.assertIsNone(page.evaluate("key=>sessionStorage.getItem(key)", INTENT))
        page.evaluate("([id,now])=>{window.fixtureAdvance(now);window.fixtureEmit('TOKEN_REFRESHED',id)}", [ADMIN, NOW + HOUR])
        page.wait_for_timeout(200)
        self.assertEqual(page.evaluate("window.fixtureProfileCalls"), 1)
        self.assertEqual(self.stored(page)["expiresAt"], NOW + DAYS30)
        page.evaluate("window.fixtureHoldProfile=false")
        # Reload creates a new provider from persisted SDK-session fixture data.
        page.reload(wait_until="domcontentloaded")
        page.evaluate("window.fixtureHoldProfile=false")
        page.wait_for_function("window.fixtureAuth?.admin===true && !window.fixtureAuth.loading")
        self.assertEqual(self.stored(page)["expiresAt"], NOW + DAYS30)
        page.evaluate("window.fixtureSignOut()")
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertIsNone(self.stored(page))

    def test_03_trusted_admin_returns_after_nine_hours_without_hydration_logout(self):
        page = self.fixture(account=ADMIN, grant=self.grant(created=NOW-HOUR), age=9*HOUR, hold=True)
        page.wait_for_function("window.fixtureProfileCalls===1")
        page.wait_for_timeout(200)
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 0)
        page.evaluate("window.fixtureHoldProfile=false")
        page.wait_for_function("window.fixtureAuth?.admin===true && !window.fixtureAuth.loading")
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 0)
        self.assertTrue(page.evaluate("window.fixtureDeviceActive"))

    def test_04_ordinary_session_still_expires_after_eight_idle_hours(self):
        page = self.fixture(account=ADMIN, age=9*HOUR)
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 1)
        self.assertIn("8 hours", page.evaluate("window.fixtureToasts.join(' ')"))

    def test_05_nonadmin_cannot_use_forged_account_grant(self):
        page = self.fixture(account=ADMIN, grant=self.grant(created=NOW-HOUR), admins=[], age=9*HOUR)
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertIsNone(self.stored(page))

    def test_06_guest_is_never_signed_in_by_an_existing_device_record(self):
        page = self.fixture(grant=self.grant())
        self.assertIsNone(page.evaluate("window.fixtureAuth.id"))
        self.assertEqual(page.evaluate("window.fixtureProfileCalls"), 0)
        self.assertIsNotNone(self.stored(page))

    def test_07_expired_absolute_grant_logs_out_even_with_recent_activity(self):
        page = self.fixture(account=ADMIN, grant=self.grant(created=NOW-DAYS30), age=0)
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertIn("30-day", page.evaluate("window.fixtureToasts.join(' ')"))
        self.assertIsNone(self.stored(page))

    def test_08_activity_and_refresh_cannot_extend_absolute_deadline(self):
        page = self.fixture(account=ADMIN, grant=self.grant(), age=0)
        for elapsed in [HOUR, 29*24*HOUR]:
            page.evaluate("now=>{window.fixtureAdvance(now);window.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))}", NOW+elapsed)
            self.assertEqual(self.stored(page)["expiresAt"], NOW+DAYS30)
        page.evaluate("now=>{window.fixtureAdvance(now);window.dispatchEvent(new KeyboardEvent('keydown',{key:'a'}))}", NOW+DAYS30)
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 1)

    def test_09_account_switch_does_not_inherit_another_admins_grant(self):
        page = self.fixture(account=ADMIN, grant=self.grant(), age=0)
        page.evaluate("([id,now,key])=>{window.fixtureAdvance(now);localStorage.setItem(key,String(now-9*3600000));window.fixtureEmit('SIGNED_IN',id)}", [OTHER, NOW+HOUR, ACTIVITY])
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 1)
        self.assertIsNotNone(self.stored(page, ADMIN))
        self.assertIsNone(self.stored(page, OTHER))

    def test_10_explicit_decline_forgets_prior_grant_after_fresh_login(self):
        page = self.fixture(account=ADMIN, grant=self.grant(created=NOW-HOUR), intent=False, age=9*HOUR)
        self.assertEqual(page.evaluate("window.fixtureAuth.id"), ADMIN)
        self.assertIsNone(self.stored(page))
        self.assertEqual(page.evaluate("window.fixtureSignouts"), 0)

    def test_11_nonadmin_or_unconfirmed_signin_never_creates_trust(self):
        for confirmed, admins in [(True, []), (False, [ADMIN])]:
            with self.subTest(confirmed=confirmed):
                page = self.fixture(account=ADMIN, admins=admins, confirmed=confirmed, intent=True)
                self.assertIsNone(self.stored(page))
                self.assertIsNone(page.evaluate("key=>sessionStorage.getItem(key)", INTENT))

    def test_12_failed_oauth_clears_pending_consent_and_device_revocation_still_signs_out(self):
        page = self.fixture()
        page.evaluate("window.fixtureFailGoogle=true")
        page.get_by_role("checkbox").check()
        page.get_by_role("button", name="Continue with Google").click()
        page.get_by_text("Synthetic OAuth unavailable", exact=True).wait_for()
        self.assertIsNone(page.evaluate("key=>sessionStorage.getItem(key)", INTENT))
        self.assertIsNone(self.stored(page))
        page = self.fixture(account=ADMIN, grant=self.grant())
        page.evaluate("window.fixtureDeviceCallbacks.onKicked()")
        page.wait_for_function("window.fixtureAuth?.id===null")
        self.assertIsNone(self.stored(page))

    def test_13_storage_failure_reports_normal_policy_instead_of_promising_thirty_days(self):
        page = self.fixture()
        page.get_by_role("checkbox").check()
        page.get_by_role("button", name="Continue with Google").click()
        page.evaluate("""() => {
          const original=Storage.prototype.setItem;
          Storage.prototype.setItem=function(key,value){
            if(this===localStorage && key.startsWith('smart-score:trusted-device:'))throw new Error('Synthetic storage quota');
            return original.call(this,key,value);
          };
          window.fixtureEmit('SIGNED_IN','fixture-admin-a');
        }""")
        page.wait_for_function("window.fixtureAuth?.admin===true && !window.fixtureAuth.loading")
        self.assertIsNone(self.stored(page))
        self.assertIn("normal 8-hour", page.evaluate("window.fixtureToasts.join(' ')"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
