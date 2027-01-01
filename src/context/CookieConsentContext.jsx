import { createContext, useCallback, useContext, useMemo, useState } from "react";

const STORAGE_KEY = "smartscore_cookie_consent";
const CookieConsentContext = createContext(null);

function readStoredConsent() {
  if (typeof window === "undefined") return null;
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

export function CookieConsentProvider({ children }) {
  const [consent, setConsent] = useState(readStoredConsent);

  const saveConsent = useCallback((advertising) => {
    const next = {
      necessary: true,
      advertising: Boolean(advertising),
      analytics: false,
      updatedAt: new Date().toISOString(),
    };
    setConsent(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("smartscore:cookie-consent", { detail: next }));
    } catch {
      // Keep the in-memory choice if storage is unavailable.
    }
  }, []);

  const value = useMemo(() => ({
    consent,
    hasDecision: Boolean(consent),
    advertisingAllowed: consent?.advertising === true,
    acceptAll: () => saveConsent(true),
    rejectOptional: () => saveConsent(false),
  }), [consent, saveConsent]);

  return <CookieConsentContext.Provider value={value}>{children}</CookieConsentContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components -- Provider and its hook intentionally share one context module.
export function useCookieConsent() {
  const context = useContext(CookieConsentContext);
  if (!context) throw new Error("useCookieConsent must be used inside CookieConsentProvider");
  return context;
}
