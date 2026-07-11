import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const VIEWPORT_PAD = 8;
const GAP = 6;
const POPOVER_WIDTH = 320;

// Lightweight hover/focus-triggered popover for revealing secondary detail
// (full text, technical detail, etc.) without taking up permanent space in
// a compact table row. Positions itself in a portal with `fixed`
// coordinates (like MultiSelectFilter's dropdown) so it isn't clipped by a
// scrollable/overflow-hidden table wrapper.
export default function HoverPopover({ content, children, className = "" }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const anchorRef = useRef(null);
  const closeTimer = useRef(null);

  function show() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(true);
  }

  function hide() {
    closeTimer.current = setTimeout(() => setOpen(false), 100);
  }

  useLayoutEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;

      let left = rect.left;
      left = Math.min(left, window.innerWidth - POPOVER_WIDTH - VIEWPORT_PAD);
      left = Math.max(VIEWPORT_PAD, left);

      const spaceBelow = window.innerHeight - rect.bottom;
      const flip = spaceBelow < 160 && rect.top > spaceBelow;

      setPosition({
        left,
        top: flip ? undefined : rect.bottom + GAP,
        bottom: flip ? window.innerHeight - rect.top + GAP : undefined,
      });
    }

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open]);

  return (
    <span
      ref={anchorRef}
      className={`inline-block ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open &&
        position &&
        createPortal(
          <div
            onMouseEnter={show}
            onMouseLeave={hide}
            style={{
              position: "fixed",
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: POPOVER_WIDTH,
            }}
            className="z-[70] max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-600 shadow-lg"
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}
