import { useEffect, useRef } from "react";

/**
 * Closes a modal/dialog on Escape, optionally locking body scroll for as
 * long as it's mounted. `onClose` can be a fresh closure every render.
 *
 * @param {(event: KeyboardEvent) => void} onClose
 * @param {{ lockScroll?: boolean }} [options]
 */
export default function useModalDismiss(onClose, { lockScroll = true } = {}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === "Escape") onCloseRef.current(event);
    }

    const previousOverflow = lockScroll ? document.body.style.overflow : null;
    if (lockScroll) document.body.style.overflow = "hidden";

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (lockScroll) document.body.style.overflow = previousOverflow;
    };
  }, [lockScroll]);
}
