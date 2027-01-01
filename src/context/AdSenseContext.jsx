import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { useCookieConsent } from "./CookieConsentContext";
import { supabase } from "../utils/supabase";

const DEFAULT_PUBLISHER_ID =
  import.meta.env.VITE_ADSENSE_PUBLISHER_ID || "ca-pub-6180310286202813";

const DEFAULT_SETTINGS = {
  enabled: true,
  publisherId: DEFAULT_PUBLISHER_ID,
  slotTop: import.meta.env.VITE_ADSENSE_SLOT_TOP || "",
  slotInfeed: import.meta.env.VITE_ADSENSE_SLOT_INFEED || "",
  slotBottom: import.meta.env.VITE_ADSENSE_SLOT_BOTTOM || "",
  slotSidebar: import.meta.env.VITE_ADSENSE_SLOT_SIDEBAR || "",
  maxAdsPerPage: 3,
};

const PREVIEW_STORAGE_KEY = "smartscore_adsense_preview";
const ADSENSE_SCRIPT_ATTR = "data-smartscore-adsense";

/**
 * AdSense is strictly restricted to student-facing content pages.
 * Never allow ads on admin pages, sign-in/auth screens, account profile/billing,
 * legal/trust pages, login-walled guest screens, or error pages.
 */
// eslint-disable-next-line react-refresh/only-export-components -- Route guard is shared with AdSenseSlot.
export function isStudentAdRoute(pathname = "", { isAuthenticated = false } = {}) {
  const path = String(pathname || "").replace(/\/+$/, "") || "/";
  if (
    path.startsWith("/admin") ||
    path.startsWith("/account") ||
    path === "/signin" ||
    path === "/privacy-policy" ||
    path === "/terms" ||
    path === "/refund-policy" ||
    path === "/about" ||
    path === "/contact" ||
    path === "/subscriptions" ||
    path === "/details" ||
    path === "/bookmarks" ||
    path === "/results"
  ) {
    return false;
  }

  if (path === "/insights" || path.startsWith("/insights/") || path === "/compare-question-paper") {
    return Boolean(isAuthenticated);
  }

  return (
    path === "/" ||
    path === "/dashboard" ||
    path.startsWith("/questions") ||
    path.startsWith("/search/syllabus") ||
    path === "/cgpa-calculator" ||
    path.startsWith("/share/report")
  );
}

function cleanupAdSenseDom() {
  if (typeof document === "undefined") return;
  document
    .querySelectorAll(".google-auto-placed, ins.adsbygoogle, iframe[id^='aswift_'], iframe[id^='google_ads_iframe']")
    .forEach((node) => node.remove());
}

function ensureAdSenseScript(publisherId) {
  if (typeof document === "undefined" || !publisherId) return;
  const src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(publisherId)}`;
  const existing = document.head.querySelector(`script[${ADSENSE_SCRIPT_ATTR}="true"]`);
  if (existing) {
    if (existing.getAttribute("src") === src) return;
    existing.remove();
  }
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  script.crossOrigin = "anonymous";
  script.setAttribute(ADSENSE_SCRIPT_ATTR, "true");
  document.head.appendChild(script);
}

function readPreviewMode() {
  if (typeof window === "undefined") return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get("previewAds");
    if (param === "1" || param === "true") {
      window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, "1");
      return true;
    }
    if (param === "0" || param === "false") {
      window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
      return false;
    }
    return window.sessionStorage.getItem(PREVIEW_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

const AdSenseContext = createContext({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  previewMode: false,
  canServeAds: false,
  setPreviewMode: () => {},
  refreshSettings: () => {},
  getSlotId: () => "",
});

export function AdSenseProvider({ children }) {
  const { pathname } = useLocation();
  const { user, profile } = useAuth();
  const { advertisingAllowed } = useCookieConsent();
  const isAdmin = Boolean(profile?.is_admin);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [rawPreviewMode, setPreviewModeState] = useState(readPreviewMode);
  const previewMode = isAdmin && rawPreviewMode;
  const isEligibleRoute = isStudentAdRoute(pathname, { isAuthenticated: Boolean(user) });
  const canServeAds = Boolean(
    settings.enabled &&
      settings.publisherId &&
      isEligibleRoute &&
      advertisingAllowed,
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (canServeAds) {
      document.body.dataset.adsenseDisabled = "false";
      ensureAdSenseScript(settings.publisherId);
      return;
    }
    document.body.dataset.adsenseDisabled = "true";
    cleanupAdSenseDom();
  }, [canServeAds, pathname, settings.publisherId]);

  const setPreviewMode = useCallback((next) => {
    const value = Boolean(next);
    setPreviewModeState(value);
    try {
      if (value) window.sessionStorage.setItem(PREVIEW_STORAGE_KEY, "1");
      else window.sessionStorage.removeItem(PREVIEW_STORAGE_KEY);
    } catch {
      // Ignore storage errors in private browsing.
    }
  }, []);

  const applySettingsRow = useCallback((data) => {
    if (!data) return;
    setSettings({
      enabled: data.enabled !== false,
      publisherId: (data.publisher_id || DEFAULT_PUBLISHER_ID).trim(),
      slotTop: (data.slot_top || DEFAULT_SETTINGS.slotTop || "").trim(),
      slotInfeed: (data.slot_infeed || DEFAULT_SETTINGS.slotInfeed || "").trim(),
      slotBottom: (data.slot_bottom || DEFAULT_SETTINGS.slotBottom || "").trim(),
      slotSidebar: (data.slot_sidebar || DEFAULT_SETTINGS.slotSidebar || "").trim(),
      maxAdsPerPage: Math.max(0, Math.min(3, Number(data.max_ads_per_page ?? 3))),
    });
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("adsense_settings")
        .select("enabled, publisher_id, slot_top, slot_infeed, slot_bottom, slot_sidebar, max_ads_per_page")
        .eq("id", 1)
        .maybeSingle();

      if (!error && data) applySettingsRow(data);
    } catch {
      // Fall back to defaults safely.
    } finally {
      setLoaded(true);
    }
  }, [applySettingsRow]);

  useEffect(() => {
    let cancelled = false;
    async function loadInitial() {
      try {
        const { data, error } = await supabase
          .from("adsense_settings")
          .select("enabled, publisher_id, slot_top, slot_infeed, slot_bottom, slot_sidebar, max_ads_per_page")
          .eq("id", 1)
          .maybeSingle();
        if (!cancelled && !error && data) applySettingsRow(data);
      } catch {
        // Fall back to defaults safely.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    }
    loadInitial();
    return () => {
      cancelled = true;
    };
  }, [applySettingsRow]);

  const getSlotId = useCallback(
    (placement) => {
      if (placement === "top") return settings.slotTop || settings.slotBottom || settings.slotInfeed;
      if (placement === "infeed") return settings.slotInfeed || settings.slotTop || settings.slotBottom;
      if (placement === "bottom") return settings.slotBottom || settings.slotTop || settings.slotInfeed;
      if (placement === "sidebar") return settings.slotSidebar || settings.slotTop;
      return settings.slotTop;
    },
    [settings],
  );

  const value = useMemo(
    () => ({
      settings,
      loaded,
      previewMode,
      canServeAds,
      setPreviewMode,
      refreshSettings,
      getSlotId,
    }),
    [settings, loaded, previewMode, canServeAds, setPreviewMode, refreshSettings, getSlotId],
  );

  return <AdSenseContext.Provider value={value}>{children}</AdSenseContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- Context hooks share their provider module throughout this app.
export function useAdSense() {
  return useContext(AdSenseContext);
}
