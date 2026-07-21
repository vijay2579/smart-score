import { useEffect, useState } from "react";

const SHOW_MS = 10_000;
const CYCLE_MS = 10 * 60 * 1000;

/**
 * Auth marketing spotlight: visible for 10 seconds on load, then hidden until
 * the next 10-minute cycle. Shown on mobile and desktop as a floating popover.
 */
export default function useAuthAiSpotlightCycle() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let hideTimer;

    function showBriefly() {
      setVisible(true);
      hideTimer = window.setTimeout(() => setVisible(false), SHOW_MS);
    }

    showBriefly();
    const cycleTimer = window.setInterval(showBriefly, CYCLE_MS);

    return () => {
      window.clearTimeout(hideTimer);
      window.clearInterval(cycleTimer);
    };
  }, []);

  return { visible };
}
