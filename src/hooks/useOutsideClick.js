import { useEffect, useRef } from "react";

/**
 * Calls `onOutside` when a pointer event lands outside every ref in `refs`
 * (e.g. a trigger button plus its portaled popup/menu). `onOutside` can be a
 * fresh closure every render — it is read from a ref inside the listener, so
 * the effect itself only needs to resubscribe when `active` or `events` change.
 *
 * @param {import("react").RefObject|import("react").RefObject[]} refs
 * @param {(event: Event) => void} onOutside
 * @param {{ active?: boolean, events?: string[] }} [options]
 */
export default function useOutsideClick(refs, onOutside, { active = true, events = ["mousedown"] } = {}) {
  const refList = Array.isArray(refs) ? refs : [refs];
  const onOutsideRef = useRef(onOutside);
  useEffect(() => {
    onOutsideRef.current = onOutside;
  });

  const eventsKey = events.join(",");

  useEffect(() => {
    if (!active) return undefined;

    function handlePointerEvent(event) {
      const isInside = refList.some((ref) => ref?.current && ref.current.contains(event.target));
      if (!isInside) onOutsideRef.current(event);
    }

    for (const eventName of events) {
      document.addEventListener(eventName, handlePointerEvent, eventName === "touchstart" ? { passive: true } : undefined);
    }
    return () => {
      for (const eventName of events) {
        document.removeEventListener(eventName, handlePointerEvent);
      }
    };
    // refList/events are re-derived from props each render; only re-subscribe on the primitives below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, eventsKey]);
}
