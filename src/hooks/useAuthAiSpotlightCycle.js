import { useEffect, useState } from "react";

const MOBILE_QUERY = "(max-width: 639px)";
const SHOW_MS = 10_000;
const CYCLE_MS = 10 * 60 * 1000;

/**
 * Auth marketing spotlight: hidden on phone; on tablet/desktop visible for
 * 10 seconds, then hidden until the next 10-minute cycle.
 */
export default function useAuthAiSpotlightCycle() {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(MOBILE_QUERY).matches : false,
  );
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(MOBILE_QUERY);
    const onChange = (event) => setIsMobile(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (isMobile) {
      setVisible(false);
      return undefined;
    }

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
  }, [isMobile]);

  return { visible: !isMobile && visible, isMobile };
}
