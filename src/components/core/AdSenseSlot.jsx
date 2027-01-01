import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { isStudentAdRoute, useAdSense } from "../../context/AdSenseContext";
import { useCookieConsent } from "../../context/CookieConsentContext";
import "../../styles/core/AdSenseSlot.scss";

const PLACEMENT_META = {
  top: {
    label: "Top Banner Ad",
    hint: "Responsive leaderboard · 728×90 desktop / 320×100 mobile",
    format: "horizontal",
  },
  infeed: {
    label: "In-Feed Ad",
    hint: "Native fluid / responsive rectangle between study items",
    format: "auto",
  },
  bottom: {
    label: "Bottom Banner Ad",
    hint: "Responsive end-of-page display / multiplex unit",
    format: "auto",
  },
};

function AdSenseIns({ publisherId, slotId, format, placement, onUnfilled }) {
  const insRef = useRef(null);

  useEffect(() => {
    const el = insRef.current;
    if (!el || !publisherId || !slotId) return undefined;

    const observer = new MutationObserver(() => {
      if (el.getAttribute("data-ad-status") === "unfilled") {
        onUnfilled();
      }
    });
    observer.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });

    if (!el.getAttribute("data-adsbygoogle-status")) {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Ignore duplicate push or adblocker errors silently.
      }
    }

    return () => observer.disconnect();
  }, [publisherId, slotId, onUnfilled]);

  return (
    <ins
      ref={insRef}
      className={`adsbygoogle adsense-slot__ins adsense-slot__ins--${placement}`}
      style={{ display: "block" }}
      data-ad-client={publisherId}
      data-ad-slot={slotId}
      data-ad-format={format}
      data-full-width-responsive="true"
    />
  );
}

/**
 * Responsive Google AdSense placement for student-facing pages only.
 * Supports up to 3 policy-compliant slots per page (top, infeed, bottom).
 *
 * - Automatically blocks rendering on admin, auth, legal, and billing routes.
 * - Remounts cleanly on SPA route/context changes so new page views request fresh ads.
 * - Collapses cleanly if unfilled or if no unit slot ID has been configured yet.
 * - Renders a clean wireframe preview when `?previewAds=1` is active.
 */
export default function AdSenseSlot({
  placement = "top",
  slotOrder = 1,
  contextKey = "",
  className = "",
}) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { settings, previewMode, canServeAds, setPreviewMode, getSlotId } = useAdSense();
  const { advertisingAllowed } = useCookieConsent();
  const [unfilledKey, setUnfilledKey] = useState(null);

  if (!isStudentAdRoute(pathname, { isAuthenticated: Boolean(user) })) return null;
  if (!advertisingAllowed && !previewMode) return null;
  if (!canServeAds && !previewMode) return null;
  if (!settings.enabled && !previewMode) return null;
  if (slotOrder > settings.maxAdsPerPage) return null;

  const meta = PLACEMENT_META[placement] ?? PLACEMENT_META.top;
  const slotId = getSlotId(placement);
  const renderKey = `${pathname}|${placement}|${slotOrder}|${contextKey}`;

  if (previewMode && !slotId) {
    return (
      <aside
        className={`adsense-slot adsense-slot--${placement} adsense-slot--preview${className ? ` ${className}` : ""}`}
        aria-label={`AdSense preview: ${meta.label}`}
        data-adsense-placement={placement}
      >
        <div className="adsense-slot__preview-head">
          <span className="adsense-slot__eyebrow">AdSense Slot #{slotOrder} · {meta.label}</span>
          <button
            type="button"
            className="adsense-slot__preview-exit"
            onClick={() => setPreviewMode(false)}
          >
            Hide preview
          </button>
        </div>
        <p className="adsense-slot__preview-hint">
          {meta.hint} — add your AdSense Ad Unit Slot ID in <code>adsense_settings</code> (or <code>VITE_ADSENSE_SLOT_*</code>) to serve live ads here.
        </p>
      </aside>
    );
  }

  // Never render an empty <ins> without a valid numeric AdSense unit slot ID
  // (Auto Ads from index.html continue running cleanly until unit IDs are added).
  if (!slotId || !settings.publisherId) return null;
  if (unfilledKey === renderKey) return null;

  return (
    <aside
      className={`adsense-slot adsense-slot--${placement}${className ? ` ${className}` : ""}`}
      aria-label="Advertisement"
      data-adsense-placement={placement}
    >
      <span className="adsense-slot__eyebrow" aria-hidden="true">Advertisement</span>
      <div className="adsense-slot__frame">
        <AdSenseIns
          key={renderKey}
          publisherId={settings.publisherId}
          slotId={slotId}
          format={meta.format}
          placement={placement}
          onUnfilled={() => setUnfilledKey(renderKey)}
        />
      </div>
    </aside>
  );
}
