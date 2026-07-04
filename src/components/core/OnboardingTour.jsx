import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import { isMobileViewport } from "../../lib/onboardingTour";
import "../../styles/component/OnboardingTour.scss";

const SPOTLIGHT_PAD = 10;
const TOOLTIP_GAP = 18;
const VIEWPORT_PAD = 16;

function TourIcon({ name }) {
  const icons = {
    sparkle: (
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" fill="currentColor" />
    ),
    home: (
      <>
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </>
    ),
    compass: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15.5 8.5-2 5-5 2 2-5 5-2z" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </>
    ),
    book: (
      <>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.35-4.35" />
      </>
    ),
    user: (
      <>
        <circle cx="12" cy="8" r="3.5" />
        <path d="M5 20c0-3.3 2.7-6 6-6s6 2.7 6 6" />
      </>
    ),
    upgrade: (
      <>
        <path d="M12 19V5" />
        <path d="M5 12l7-7 7 7" />
      </>
    ),
    coin: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
        <path d="M12 6.5v11" />
      </>
    ),
    filter: (
      <>
        <path d="M4 6h16M7 12h10M10 18h4" />
      </>
    ),
    rocket: (
      <>
        <path d="M4.5 16.5 9 12l-1-4 4-1 4.5 4.5-4 4-4-1z" />
        <path d="M9 12l3 3" />
        <path d="M14 5l5 5" />
      </>
    ),
  };

  const fill = name === "sparkle" ? "currentColor" : "none";
  const stroke = name === "sparkle" ? undefined : "currentColor";

  return (
    <svg
      viewBox="0 0 24 24"
      fill={fill}
      stroke={stroke}
      strokeWidth={name === "sparkle" ? undefined : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name] ?? icons.sparkle}
    </svg>
  );
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function findTourTarget(selector) {
  if (!selector) return null;

  const isDesktop = window.matchMedia("(min-width: 768px)").matches;
  const isSidebarTarget = selector.includes("sidebar-");

  if (isDesktop && isSidebarTarget) {
    return document.querySelector(`.sidebar--desktop ${selector}`);
  }

  if (!isDesktop && isSidebarTarget) {
    return document.querySelector(`.sidebar--mobile ${selector}`) ?? document.querySelector(selector);
  }

  return document.querySelector(selector);
}

function getTargetRect(target) {
  if (!target) return null;
  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return null;
  return {
    top: rect.top - SPOTLIGHT_PAD,
    left: rect.left - SPOTLIGHT_PAD,
    width: rect.width + SPOTLIGHT_PAD * 2,
    height: rect.height + SPOTLIGHT_PAD * 2,
  };
}

function computeTooltipPosition(placement, rect, tooltipSize, viewport) {
  const { width: tw, height: th } = tooltipSize;

  if (!rect || placement === "center") {
    return {
      top: clamp((viewport.height - th) / 2, VIEWPORT_PAD, viewport.height - th - VIEWPORT_PAD),
      left: clamp((viewport.width - tw) / 2, VIEWPORT_PAD, viewport.width - tw - VIEWPORT_PAD),
    };
  }

  let top;
  let left;

  switch (placement) {
    case "top":
      top = rect.top - th - TOOLTIP_GAP;
      left = rect.left + rect.width / 2 - tw / 2;
      break;
    case "bottom":
      top = rect.bottom + TOOLTIP_GAP;
      left = rect.left + rect.width / 2 - tw / 2;
      break;
    case "bottom-end":
      top = rect.bottom + TOOLTIP_GAP;
      left = rect.left + rect.width - tw;
      break;
    case "left":
      top = rect.top + rect.height / 2 - th / 2;
      left = rect.left - tw - TOOLTIP_GAP;
      break;
    case "right":
      top = rect.top + rect.height / 2 - th / 2;
      left = rect.left + rect.width + TOOLTIP_GAP;
      break;
    default:
      top = rect.bottom + TOOLTIP_GAP;
      left = rect.left;
  }

  return {
    top: clamp(top, VIEWPORT_PAD, viewport.height - th - VIEWPORT_PAD),
    left: clamp(left, VIEWPORT_PAD, viewport.width - tw - VIEWPORT_PAD),
  };
}

export default function OnboardingTour({
  steps,
  stepIndex,
  onNext,
  onBack,
  onSkip,
  onFinish,
  openSidebar,
}) {
  const step = steps[stepIndex];
  const [spotlight, setSpotlight] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ top: 0, left: 0 });
  const [tooltipReady, setTooltipReady] = useState(false);
  const tooltipRef = useCallback((node) => {
    if (node) node.dataset.measured = "1";
  }, []);

  const isCenterStep = useMemo(() => {
    if (!step) return true;
    if (step.placement === "center") return true;
    if (isMobileViewport() && step.mobilePlacement === "center") return true;
    return false;
  }, [step]);

  const effectivePlacement = useMemo(() => {
    if (!step) return "center";
    if (isMobileViewport() && step.mobilePlacement) return step.mobilePlacement;
    return step.placement ?? "bottom";
  }, [step]);

  const measure = useCallback(() => {
    if (!step) return;

    const viewport = { width: window.innerWidth, height: window.innerHeight };
    let target = null;

    if (step.target && !isCenterStep) {
      target = findTourTarget(step.target);
      if (target) {
        target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }

    const rect = isCenterStep ? null : getTargetRect(target);
    setSpotlight(rect);

    const tooltipEl = document.querySelector(".onboarding-tour__card");
    const tooltipSize = tooltipEl
      ? { width: tooltipEl.offsetWidth, height: tooltipEl.offsetHeight }
      : { width: Math.min(420, viewport.width - VIEWPORT_PAD * 2), height: 320 };

    setTooltipPos(computeTooltipPosition(effectivePlacement, rect, tooltipSize, viewport));
    setTooltipReady(true);
  }, [step, isCenterStep, effectivePlacement]);

  useLayoutEffect(() => {
    setTooltipReady(false);

    if (step?.openSidebarOnMobile && isMobileViewport()) {
      openSidebar?.();
    }

    const frame = requestAnimationFrame(measure);
    const remeasureTimer =
      step?.openSidebarOnMobile && isMobileViewport()
        ? window.setTimeout(measure, 360)
        : null;

    return () => {
      cancelAnimationFrame(frame);
      if (remeasureTimer) window.clearTimeout(remeasureTimer);
    };
  }, [step, stepIndex, measure, openSidebar]);

  useEffect(() => {
    function handleResize() {
      measure();
    }

    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleResize, true);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleResize, true);
    };
  }, [measure]);

  useEffect(() => {
    if (!tooltipReady) return undefined;
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [tooltipReady, measure]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        onSkip();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onSkip]);

  if (!step) return null;

  const isFirst = stepIndex === 0;
  const isLast = step.isLast || stepIndex === steps.length - 1;

  return createPortal(
    <div className="onboarding-tour" role="presentation">
      <svg className="onboarding-tour__mask" aria-hidden="true">
        <defs>
          <mask id="onboarding-tour-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {spotlight && (
              <rect
                x={spotlight.left}
                y={spotlight.top}
                width={spotlight.width}
                height={spotlight.height}
                rx="14"
                ry="14"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          className="onboarding-tour__overlay"
          mask="url(#onboarding-tour-mask)"
        />
      </svg>

      {spotlight && (
        <div
          className="onboarding-tour__ring"
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
          }}
          aria-hidden="true"
        />
      )}

      <div
        ref={tooltipRef}
        className={`onboarding-tour__card${isCenterStep ? " onboarding-tour__card--center" : ""}${tooltipReady ? " onboarding-tour__card--ready" : ""}`}
        style={{ top: tooltipPos.top, left: tooltipPos.left }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-tour-title"
        aria-describedby="onboarding-tour-body"
      >
        <div className="onboarding-tour__card-glow" aria-hidden="true" />

        <header className="onboarding-tour__header">
          <div className="onboarding-tour__icon-wrap">
            <TourIcon name={step.icon} />
          </div>
          <div className="onboarding-tour__header-copy">
            <p className="onboarding-tour__eyebrow">{step.eyebrow}</p>
            <h2 id="onboarding-tour-title" className="onboarding-tour__title">
              {step.title}
            </h2>
          </div>
          <button type="button" className="onboarding-tour__close" onClick={onSkip} aria-label="Skip tour">
            ×
          </button>
        </header>

        <div id="onboarding-tour-body" className="onboarding-tour__body">
          <p className="onboarding-tour__lead">{step.body}</p>
          {step.bullets?.length > 0 && (
            <ul className="onboarding-tour__bullets">
              {step.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          )}
        </div>

        <footer className="onboarding-tour__footer">
          <div className="onboarding-tour__progress" aria-label={`Step ${stepIndex + 1} of ${steps.length}`}>
            {steps.map((item, index) => (
              <span
                key={item.id}
                className={`onboarding-tour__dot${index === stepIndex ? " onboarding-tour__dot--active" : ""}${index < stepIndex ? " onboarding-tour__dot--done" : ""}`}
              />
            ))}
          </div>

          <div className="onboarding-tour__actions">
            {!isFirst && (
              <AppButton variant="outline" size="sm" onClick={onBack}>
                Back
              </AppButton>
            )}
            <AppButton variant="link" size="sm" onClick={onSkip} className="onboarding-tour__skip">
              Skip tour
            </AppButton>
            {isLast ? (
              <AppButton variant="primary" size="sm" onClick={onFinish}>
                Start exploring
              </AppButton>
            ) : (
              <AppButton variant="primary" size="sm" onClick={onNext}>
                Next
              </AppButton>
            )}
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
