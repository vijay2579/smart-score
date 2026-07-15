import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import OnboardingTour from "../components/core/OnboardingTour";
import { buildTourSteps } from "../config/onboardingTourSteps";
import { useAuth } from "./AuthContext";
import { usePaywallSettings } from "./PaywallSettingsContext";
import { markTourCompleted } from "../lib/onboardingTour";

export const OnboardingTourContext = createContext(null);

export function useOnboardingTour() {
  const context = useContext(OnboardingTourContext);
  if (!context) {
    throw new Error("useOnboardingTour must be used within OnboardingTourProvider");
  }
  return context;
}

export function OnboardingTourProvider({ children }) {
  const { user, profile } = useAuth();
  const { paymentsEnabled } = usePaywallSettings();
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const sidebarOpenerRef = useRef(null);

  const steps = useMemo(
    () =>
      buildTourSteps({
        firstName: profile?.first_name,
        isAdmin: Boolean(profile?.is_admin),
        paymentsEnabled,
      }),
    [profile?.first_name, profile?.is_admin, paymentsEnabled],
  );

  const registerSidebarOpener = useCallback((opener) => {
    sidebarOpenerRef.current = opener;
  }, []);

  const openSidebar = useCallback(() => {
    sidebarOpenerRef.current?.();
  }, []);

  const startTour = useCallback(() => {
    setStepIndex(0);
    setActive(true);
  }, []);

  const finishTour = useCallback(() => {
    setActive(false);
    setStepIndex(0);
    if (user?.id) {
      markTourCompleted(user.id);
    }
  }, [user?.id]);

  const goNext = useCallback(() => {
    setStepIndex((current) => {
      if (current >= steps.length - 1) {
        finishTour();
        return 0;
      }
      return current + 1;
    });
  }, [finishTour, steps.length]);

  const goBack = useCallback(() => {
    setStepIndex((current) => Math.max(0, current - 1));
  }, []);

  const skipTour = useCallback(() => {
    finishTour();
  }, [finishTour]);

  const value = useMemo(
    () => ({
      active,
      stepIndex,
      steps,
      startTour,
      finishTour,
      skipTour,
      registerSidebarOpener,
      openSidebar,
    }),
    [active, stepIndex, steps, startTour, finishTour, skipTour, registerSidebarOpener, openSidebar],
  );

  return (
    <OnboardingTourContext.Provider value={value}>
      {children}
      {active && (
        <OnboardingTour
          steps={steps}
          stepIndex={stepIndex}
          onNext={goNext}
          onBack={goBack}
          onSkip={skipTour}
          onFinish={finishTour}
          openSidebar={openSidebar}
        />
      )}
    </OnboardingTourContext.Provider>
  );
}
