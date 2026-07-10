import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useOnboardingTour } from "../context/OnboardingTourContext";
import { isDetailsComplete } from "../lib/auth";
import { useGetMyAppRatingQuery } from "../store/contentApi";
import {
  hasCompletedTour,
  hasPendingTour,
} from "../lib/onboardingTour";
import {
  readRatingDismissedAt,
  shouldShowAppRatingPrompt,
  writeRatingDismissedAt,
} from "../utils/appRatingPrompt";

export default function useAppRatingPrompt() {
  const { user, profile } = useAuth();
  const { active: tourActive } = useOnboardingTour();
  const { data: myRating, isFetching, isSuccess } = useGetMyAppRatingQuery(user?.id, {
    skip: !user?.id,
  });

  const [dismissedAt, setDismissedAt] = useState(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setDismissedAt(null);
      setVisible(false);
      return;
    }
    setDismissedAt(readRatingDismissedAt(user.id));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || isFetching || !isSuccess) {
      setVisible(false);
      return;
    }

    // Prefer the onboarding tour over the rating prompt after first profile setup.
    if (tourActive || hasPendingTour() || !hasCompletedTour(user.id)) {
      setVisible(false);
      return;
    }

    const shouldShow = shouldShowAppRatingPrompt({
      userId: user.id,
      user,
      hasRated: Boolean(myRating?.rating),
      dismissedAt,
      profileComplete: isDetailsComplete(profile),
      isAdmin: Boolean(profile?.is_admin),
      tourActive,
    });

    setVisible(shouldShow);
  }, [user, myRating, dismissedAt, profile, isFetching, isSuccess, tourActive]);

  function dismiss() {
    if (!user?.id) return;
    writeRatingDismissedAt(user.id);
    setDismissedAt(Date.now());
    setVisible(false);
  }

  function closeAfterSubmit() {
    setVisible(false);
  }

  return {
    visible,
    hasRated: Boolean(myRating?.rating),
    dismiss,
    closeAfterSubmit,
  };
}
